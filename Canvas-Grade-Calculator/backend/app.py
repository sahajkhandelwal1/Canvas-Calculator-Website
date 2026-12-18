from flask import Flask, request, jsonify
from flask_cors import CORS
import requests
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
import os
import concurrent.futures
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urljoin, urlsplit

app = Flask(__name__)
CORS(app)

USER_ID = "self"

def make_headers(token):
    return {"Authorization": f"Bearer {token}"}

def get_base_url(canvas_url):
    """Construct base URL from canvas domain"""
    # Remove any protocol and trailing slashes
    clean_url = canvas_url.replace('https://', '').replace('http://', '').rstrip('/')
    return f"https://{clean_url}/api/v1"

def canvas_pages(url, headers, *, parallel=False):
    """Follow Canvas pagination, including cursor links without a last page."""
    def numbered_page(page_url):
        response = requests.get(page_url, headers=headers, timeout=(3, 12))
        response.raise_for_status()
        return response.json()

    origin = urlsplit(url)
    seen = set()
    with requests.Session() as session:
        while url:
            target = urlsplit(url)
            if (target.scheme, target.netloc) != (origin.scheme, origin.netloc) or url in seen:
                raise requests.RequestException("Invalid Canvas pagination link")
            seen.add(url)
            response = session.get(url, headers=headers, timeout=(3, 8))
            response.raise_for_status()
            yield from response.json()
            # Only parallelize individual course drill-downs. Dashboard requests
            # already run across courses in parallel and must not nest pools.
            if parallel and len(seen) == 1:
                last_url = response.links.get('last', {}).get('url', '')
                last = parse_qs(urlsplit(last_url).query).get('page', [''])[0]
                if last.isdecimal() and int(last) > 1:
                    pages = (f"{url}&page={n}" for n in range(2, int(last) + 1))
                    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as executor:
                        for rows in executor.map(numbered_page, pages):
                            yield from rows
                    return
            link = response.links.get('next', {}).get('url')
            url = urljoin(url, link) if link else None


def submission_url(base, course_id):
    return (f"{base}/courses/{course_id}/students/submissions"
            f"?student_ids[]={USER_ID}&include[]=assignment&per_page=100")


@app.route('/api/courses', methods=['POST'])
def get_courses():
    token = request.json.get('token')
    if not token:
        return jsonify({'error': 'Token required'}), 400

    base = get_base_url(request.json.get('canvasUrl', 'cuhsd.instructure.com'))
    headers = make_headers(token)
    user_url = f"{base}/users/{USER_ID}"
    courses_url = (f"{user_url}/courses?enrollment_state=active&per_page=100"
                   "&include[]=enrollments&include[]=total_scores")

    def profile():
        try:
            response = requests.get(user_url, headers=headers, timeout=5)
            response.raise_for_status()
            user = response.json()
            return {'name': user.get('name', 'Unknown User'), 'id': user.get('id')}
        except requests.RequestException:
            return {'name': 'Unknown User', 'id': None}

    def fetch_list(url):
        return list(canvas_pages(url, headers))

    # Overlap the profile lookup with the course list. Only missing scores
    # require additional data. Share a single worker budget across all courses.
    result = []
    pending = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as executor:
        user = executor.submit(profile)
        try:
            for course in canvas_pages(courses_url, headers):
                summary = {
                    'id': course['id'], 'name': course.get('name', 'Unnamed Course'),
                    'current_score': None, 'current_grade': None,
                }
                for enrollment in course.get('enrollments', []):
                    if enrollment.get('computed_current_score') is not None:
                        summary['current_score'] = enrollment['computed_current_score']
                        summary['current_grade'] = enrollment.get('computed_current_grade')
                result.append(summary)
                if summary['current_score'] is None:
                    groups_url = f"{base}/courses/{course['id']}/assignment_groups?per_page=100"
                    pending.append((
                        summary,
                        executor.submit(fetch_list, submission_url(base, course['id'])),
                        executor.submit(fetch_list, groups_url),
                    ))
        except requests.RequestException as error:
            status = error.response.status_code if error.response is not None else 502
            return jsonify({'error': 'Could not load courses.'}), status if status in (401, 403) else 502

        for summary, submissions, groups in pending:
            try:
                score = calculate_grade_logic(submissions.result(), groups.result())
                if score is not None:
                    summary['current_score'] = round(score, 2)
                    summary['current_grade'] = score_to_letter_grade(score)
            except (requests.RequestException, ValueError, KeyError, TypeError, AttributeError):
                # One unavailable course must not prevent the others from loading.
                continue

    return jsonify(courses=result, user=user.result())


@app.route('/api/course/<int:course_id>/assignments', methods=['POST'])
def get_assignments(course_id):
    token = request.json.get('token')
    canvas_url = request.json.get('canvasUrl', 'cuhsd.instructure.com')

    if not token:
        return jsonify({'error': 'Token required'}), 400

    url = submission_url(get_base_url(canvas_url), course_id) + "&include[]=submission_comments"
    try:
        return jsonify(list(canvas_pages(url, make_headers(token), parallel=True)))
    except requests.RequestException:
        # A partial submission list would lead to incorrect projected grades.
        return jsonify({'error': 'Failed to load all course assignments.'}), 502


@app.route('/api/course/<int:course_id>/groups', methods=['POST'])
def get_assignment_groups(course_id):
    token = request.json.get('token')
    canvas_url = request.json.get('canvasUrl', 'cuhsd.instructure.com')
    
    if not token:
        return jsonify({'error': 'Token required'}), 400
    
    BASE_URL = get_base_url(canvas_url)
    headers = make_headers(token)
    url = f"{BASE_URL}/courses/{course_id}/assignment_groups?per_page=100"

    try:
        return jsonify(list(canvas_pages(url, headers)))
    except requests.exceptions.RequestException as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/course/<int:course_id>/grading-scheme', methods=['POST'])
def get_grading_scheme(course_id):
    token = request.json.get('token')
    canvas_url = request.json.get('canvasUrl', 'cuhsd.instructure.com')
    
    if not token:
        return jsonify({'error': 'Token required'}), 400
    
    BASE_URL = get_base_url(canvas_url)
    headers = make_headers(token)
    
    def normalize(scheme):
        """Return [{'name': str, 'value': float}] sorted high→low, or None."""
        if isinstance(scheme, dict):
            scheme = scheme.get('grading_scheme') or scheme.get('data')
        if not isinstance(scheme, list) or not scheme:
            return None
        out = []
        for entry in scheme:
            if isinstance(entry, (list, tuple)) and len(entry) >= 2:
                name, value = entry[0], entry[1]
            elif isinstance(entry, dict):
                name, value = entry.get('name'), entry.get('value')
            else:
                continue
            try:
                out.append({'name': str(name), 'value': float(value)})
            except (TypeError, ValueError):
                continue
        if not out:
            return None
        out.sort(key=lambda e: e['value'], reverse=True)
        return out

    try:
        # 1) The course object can embed the scheme the course actually uses
        course_url = f"{BASE_URL}/courses/{course_id}"
        course_response = requests.get(
            course_url,
            headers=headers,
            params={'include[]': ['grading_scheme', 'grading_standard']},
            timeout=10,
        )

        if course_response.status_code == 200:
            course_data = course_response.json()
            for key in ('grading_scheme', 'grading_standard'):
                scheme = normalize(course_data.get(key))
                if scheme:
                    return jsonify({'grading_scheme': scheme, 'source': 'course'})

            # 2) Otherwise look up the course's grading standard by id
            standard_id = course_data.get('grading_standard_id')
            if standard_id:
                for path in (f"courses/{course_id}", f"accounts/{course_data.get('account_id')}"):
                    if 'None' in path:
                        continue
                    gs_response = requests.get(
                        f"{BASE_URL}/{path}/grading_standards/{standard_id}",
                        headers=headers,
                        timeout=10,
                    )
                    if gs_response.status_code == 200:
                        scheme = normalize(gs_response.json())
                        if scheme:
                            return jsonify({'grading_scheme': scheme, 'source': 'standard'})

        # No custom scheme found; frontend falls back to the default scale
        return jsonify({'grading_scheme': None})

    except requests.exceptions.RequestException as e:
        return jsonify({'error': str(e)}), 500

def score_to_letter_grade(score, grading_scheme=None):
    """Convert a percentage score to a letter grade using the grading scheme"""
    if score is None:
        return None
    
    # If custom grading scheme provided, use it
    if grading_scheme and isinstance(grading_scheme, list):
        for entry in grading_scheme:
            if isinstance(entry, dict):
                name = entry.get('name', '')
                value = entry.get('value', 0)
                # Canvas grading schemes use decimal values (0.9 = 90%)
                if score >= (value * 100):
                    return name
    
    # Default grading scale
    if score >= 97:
        return "A+"
    elif score >= 93:
        return "A"
    elif score >= 90:
        return "A-"
    elif score >= 87:
        return "B+"
    elif score >= 83:
        return "B"
    elif score >= 80:
        return "B-"
    elif score >= 77:
        return "C+"
    elif score >= 73:
        return "C"
    elif score >= 70:
        return "C-"
    elif score >= 67:
        return "D+"
    elif score >= 63:
        return "D"
    elif score >= 60:
        return "D-"
    else:
        return "F"

@app.route('/api/calculate-grade', methods=['POST'])
def calculate_grade():
    data = request.json
    assignments = data.get('assignments', [])
    assignment_groups = data.get('assignment_groups', [])
    modifications = data.get('modifications', {})
    
    # Convert string keys to integers
    modifications = {int(k): v for k, v in modifications.items()}
    
    grade = calculate_grade_logic(assignments, assignment_groups, modifications)
    
    # Log grade calculations (without showing the actual grade for privacy)
    if modifications:
        print(f"🧮 Calculated projected grade with {len(modifications)} modifications")
    
    return jsonify({'grade': grade})

def agenda_for_course(base, headers, course, now):
    """One submission stream supplies due dates and completion for both lists."""
    items = []
    for submission in canvas_pages(submission_url(base, course['id']), headers):
        if submission.get('score') is not None or submission.get('workflow_state') in (
            'submitted', 'graded', 'pending_review'
        ):
            continue
        assignment = submission.get('assignment') or {}
        due_at = assignment.get('due_at')
        if not due_at:
            continue
        try:
            due = datetime.fromisoformat(due_at.replace('Z', '+00:00'))
            if not now - timedelta(days=90) < due < now + timedelta(days=60) or due == now:
                continue
            item = {
                'course_id': course['id'],
                'course_name': course.get('name', 'Unknown Course'),
                'assignment_name': assignment.get('name', 'Unnamed Assignment'),
                'due_at': due_at,
                'lock_at': assignment.get('lock_at'),
                'points_possible': assignment.get('points_possible', 0),
                'html_url': assignment.get('html_url') or '',
                'assignment_id': assignment.get('id'),
            }
            if due < now:
                lock = item['lock_at']
                item['is_locked'] = bool(lock) and datetime.fromisoformat(lock.replace('Z', '+00:00')) < now
                item['days_overdue'] = (now - due).days
            items.append((due, item))
        except (ValueError, TypeError, AttributeError):
            continue
    return items


@app.route('/api/agenda', methods=['POST'])
@app.route('/api/upcoming-assignments', methods=['POST'], defaults={'section': 'upcoming'})
@app.route('/api/overdue-assignments', methods=['POST'], defaults={'section': 'overdue'})
def get_agenda(section=None):
    token = request.json.get('token')
    if not token:
        return jsonify({'error': 'Token required'}), 400
    base = get_base_url(request.json.get('canvasUrl', 'cuhsd.instructure.com'))
    headers = make_headers(token)
    courses = request.json.get('courses')
    if courses is None:
        try:
            url = f"{base}/users/{USER_ID}/courses?enrollment_state=active&per_page=100"
            courses = list(canvas_pages(url, headers))
        except requests.RequestException as error:
            return jsonify({'error': str(error)}), 502
    elif not isinstance(courses, list) or len(courses) > 100 or any(
        not isinstance(c, dict) or type(c.get('id')) is not int for c in courses
    ):
        return jsonify({'error': 'Invalid course list'}), 400

    now = datetime.now(timezone.utc)
    items = []
    failures = 0
    unique_courses = {course['id']: course for course in courses}
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as executor:
        jobs = [executor.submit(agenda_for_course, base, headers, course, now)
                for course in unique_courses.values()]
        for job in concurrent.futures.as_completed(jobs):
            try:
                items.extend(job.result())
            except requests.RequestException:
                failures += 1
    if failures and failures == len(jobs) and not section:
        return jsonify({'error': 'Could not load the agenda from Canvas.'}), 502

    items.sort(key=lambda pair: pair[0])
    agenda = {
        'upcoming': [item for due, item in items if due > now][:10],
        'overdue': [item for due, item in reversed(items) if due < now][:15],
    }
    if failures:
        agenda['partial'] = True
    return jsonify(agenda[section] if section else agenda)


def calculate_grade_logic(assignments, assignment_groups, modifications=None):
    group_map = {g['id']: g for g in assignment_groups}
    grouped_assignments = {}
    
    for i, s in enumerate(assignments):
        assignment = s.get("assignment", {})
        group_id = assignment.get("assignment_group_id")
        
        if assignment.get('omit_from_final_grade', False):
            continue
        
        if group_id not in grouped_assignments:
            grouped_assignments[group_id] = []
        
        grouped_assignments[group_id].append((i, s, assignment))
    
    total_weight = 0
    weighted_grade = 0
    
    for group_id, group_assignments in grouped_assignments.items():
        group_info = group_map.get(group_id, {})
        group_weight = group_info.get('group_weight', 0)
        
        drop_lowest = group_info.get('rules', {}).get('drop_lowest', 0)
        drop_highest = group_info.get('rules', {}).get('drop_highest', 0)
        never_drop = group_info.get('rules', {}).get('never_drop', [])
        
        all_assignments = []
        for i, s, assignment in group_assignments:
            points_possible = assignment.get("points_possible") or 0
            points_earned = s.get("score")
            assignment_id = assignment.get("id")
            
            if modifications and i in modifications:
                points_earned = modifications[i]
            
            if points_possible and points_possible > 0 and points_earned is not None:
                percentage = (points_earned / points_possible) * 100
                all_assignments.append({
                    'earned': points_earned,
                    'possible': points_possible,
                    'percentage': percentage,
                    'id': assignment_id,
                    'never_drop': assignment_id in never_drop
                })
        
        if len(all_assignments) > 0:
            never_drop_assignments = [a for a in all_assignments if a.get('never_drop', False)]
            droppable = [a for a in all_assignments if not a.get('never_drop', False)]
            droppable_sorted = sorted(droppable, key=lambda x: x['percentage'])
            
            # Canvas always keeps at least one score: it drops as many of the
            # lowest as it can, and skips drop_highest if nothing would be left.
            droppable_count = len(droppable_sorted)
            if droppable_count > 0:
                drop_lowest = min(drop_lowest or 0, droppable_count - 1)
                drop_highest = drop_highest or 0
                if drop_lowest + drop_highest >= droppable_count:
                    drop_highest = 0
                droppable_sorted = droppable_sorted[drop_lowest:droppable_count - drop_highest]
            
            final_assignments = never_drop_assignments + droppable_sorted
            
            group_earned = sum(a['earned'] for a in final_assignments)
            group_possible = sum(a['possible'] for a in final_assignments)
            
            if group_possible > 0:
                group_percentage = (group_earned / group_possible) * 100
                weighted_grade += (group_percentage * group_weight / 100)
                total_weight += group_weight
    
    if total_weight == 0:
        all_graded = []
        for group_id, group_assignments in grouped_assignments.items():
            for i, s, assignment in group_assignments:
                points_possible = assignment.get("points_possible", 0)
                points_earned = s.get("score")
                
                if modifications and i in modifications:
                    points_earned = modifications[i]
                
                if points_earned is not None and points_possible > 0:
                    all_graded.append({'earned': points_earned, 'possible': points_possible})
        
        if len(all_graded) == 0:
            return None
        
        total_earned = sum(a['earned'] for a in all_graded)
        total_possible = sum(a['possible'] for a in all_graded)
        return (total_earned / total_possible) * 100
    
    # Normalize the grade if weights don't add up to 100%
    # Canvas does this automatically - scales the grade proportionally
    if total_weight > 0 and total_weight != 100:
        weighted_grade = (weighted_grade / total_weight) * 100
    
    return weighted_grade

@app.route('/api/feedback', methods=['POST'])
def send_feedback():
    """Send feedback email - saves to log file and attempts email delivery"""
    try:
        feedback_text = request.json.get('feedback', '')
        user_name = request.json.get('email', 'Anonymous')  # Using 'email' field for backward compatibility
        user_id = request.json.get('userId', 'Unknown')
        
        if not feedback_text:
            return jsonify({'error': 'Feedback text required'}), 400
        
        # Log feedback to console (IMPORTANT - CHECK YOUR TERMINAL!)
        print("\n" + "="*60)
        print("🎉 NEW FEEDBACK RECEIVED!")
        print("="*60)
        print(f"From: {user_name} (ID: {user_id})")
        print(f"Message:\n{feedback_text}")
        print("="*60 + "\n")
        
        # Save to file as backup (PRIMARY METHOD)
        from datetime import datetime
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        try:
            with open('feedback.log', 'a', encoding='utf-8') as f:
                f.write(f"\n{'='*60}\n")
                f.write(f"Timestamp: {timestamp}\n")
                f.write(f"From: {user_name} (ID: {user_id})\n")
                f.write(f"Message:\n{feedback_text}\n")
                f.write(f"{'='*60}\n")
            print("✅ Feedback saved to feedback.log")
        except Exception as file_error:
            print(f"⚠️  Could not save to file: {file_error}")
        
        # Try to send email using Gmail SMTP
        try:
            print("📧 Attempting to send email via SMTP...")
            
            # Get SMTP credentials from environment variables
            smtp_email = os.environ.get('SMTP_EMAIL')
            smtp_password = os.environ.get('SMTP_PASSWORD')
            
            if smtp_email and smtp_password:
                msg = MIMEMultipart()
                msg['From'] = smtp_email
                msg['To'] = 'sahajkhandelwal2@gmail.com'
                msg['Subject'] = 'Canvas Plus Feedback'
                
                body = f"""
New feedback received from Canvas Plus!

From: {user_name} (Canvas ID: {user_id})
Timestamp: {timestamp}

Message:
{feedback_text}
"""
                msg.attach(MIMEText(body, 'plain'))
                
                # Connect to Gmail SMTP server
                server = smtplib.SMTP('smtp.gmail.com', 587)
                server.starttls()
                server.login(smtp_email, smtp_password)
                server.send_message(msg)
                server.quit()
                
                print("✅ Email sent successfully via SMTP!")
            else:
                print("ℹ️  SMTP credentials not configured (set SMTP_EMAIL and SMTP_PASSWORD env vars)")
                print("ℹ️  Feedback saved to log file - check feedback.log")
        except Exception as email_error:
            print(f"⚠️  Could not send email: {email_error}")
            print("ℹ️  Feedback still saved to log file")
        
        # Always return success since we saved to log file
        return jsonify({
            'success': True, 
            'message': 'Feedback received! Check the server logs or feedback.log file.'
        })
            
    except Exception as e:
        print(f"❌ Error processing feedback: {e}")
        return jsonify({'error': str(e)}), 500

if __name__ == '__main__':
    import logging
    
    # Disable Flask's default request logging
    log = logging.getLogger('werkzeug')
    log.setLevel(logging.ERROR)
    
    port = int(os.environ.get('PORT', 5001))
    app.run(debug=False, host='0.0.0.0', port=port)
