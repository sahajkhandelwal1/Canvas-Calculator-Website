import { useState, useEffect, useRef } from 'react'
import { Analytics } from "@vercel/analytics/react"
import CountUp from './CountUp'
import BounceCards from './BounceCards'
import { gradeBandClass } from './gradeBand'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  rectSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import './App.css'

function SortableCourseCard({ course, onClick, displayName }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ 
    id: course.id,
    transition: {
      duration: 200,
      easing: 'cubic-bezier(0.25, 1, 0.5, 1)',
    },
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition: transition || 'transform 200ms cubic-bezier(0.25, 1, 0.5, 1)',
  }

  const handleClick = (e) => {
    if (!isDragging) {
      onClick()
    }
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={`course-card ${isDragging ? 'dragging' : ''}`}
      onClick={handleClick}
    >
      <h3>{displayName}</h3>
      {course.current_score !== null ? (
        <div className="grade">
          <span className={`grade-letter ${gradeBandClass(course.current_grade)}`}>{course.current_grade}</span>
          <span className="grade-percent">
            <CountUp 
              from={0} 
              to={course.current_score} 
              duration={1}
              className="count-up-text"
            />%
          </span>
        </div>
      ) : (
        <div className="no-grade">No grade yet</div>
      )}
    </div>
  )
}

// Fallback scale used when a course has no custom grading scheme
const DEFAULT_GRADING_SCALE = [
  { name: 'A+', cutoff: 97 }, { name: 'A', cutoff: 93 }, { name: 'A-', cutoff: 90 },
  { name: 'B+', cutoff: 87 }, { name: 'B', cutoff: 83 }, { name: 'B-', cutoff: 80 },
  { name: 'C+', cutoff: 77 }, { name: 'C', cutoff: 73 }, { name: 'C-', cutoff: 70 },
  { name: 'D+', cutoff: 67 }, { name: 'D', cutoff: 63 }, { name: 'D-', cutoff: 60 },
  { name: 'F', cutoff: 0 }
]

function App() {
  const [token, setToken] = useState(() => {
    return localStorage.getItem('canvasToken') || ''
  })
  const [canvasUrl, setCanvasUrl] = useState(() => {
    return localStorage.getItem('canvasUrl') || 'cuhsd.instructure.com'
  })
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [courses, setCourses] = useState([])
  const [selectedCourse, setSelectedCourse] = useState(null)
  const [assignments, setAssignments] = useState([])
  const [assignmentGroups, setAssignmentGroups] = useState([])
  const [modifications, setModifications] = useState({})
  const [droppedAssignments, setDroppedAssignments] = useState({})
  const [currentGrade, setCurrentGrade] = useState(null)
  const [projectedGrade, setProjectedGrade] = useState(null)
  const [courseGradingScheme, setCourseGradingScheme] = useState(null)
  const activeCourseIdRef = useRef(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [upcomingAssignments, setUpcomingAssignments] = useState([])
  const [loadingUpcoming, setLoadingUpcoming] = useState(false)
  const [overdueAssignments, setOverdueAssignments] = useState([])
  const [loadingOverdue, setLoadingOverdue] = useState(false)
  const [assignmentsTab, setAssignmentsTab] = useState('upcoming')
  const [completedAssignments, setCompletedAssignments] = useState(() => {
    const saved = localStorage.getItem('completedAssignments')
    return saved ? JSON.parse(saved) : {}
  })
  const [hypotheticalAssignments, setHypotheticalAssignments] = useState({})
  // What-if categories the user adds (e.g. a final exam not in Canvas yet) and
  // what-if weights for existing categories, keyed by group id
  const [customGroups, setCustomGroups] = useState([])
  const [weightOverrides, setWeightOverrides] = useState({})
  const [collapsedCustomGroups, setCollapsedCustomGroups] = useState({})
  const [showSlowLoadingMessage, setShowSlowLoadingMessage] = useState(false)
  const [loadingProgress, setLoadingProgress] = useState(0)
  const [isInitialLoad, setIsInitialLoad] = useState(true)
  const [showFeedback, setShowFeedback] = useState(false)
  const [feedbackText, setFeedbackText] = useState('')
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false)
  const [feedbackLoading, setFeedbackLoading] = useState(false)
  const [showBgCustomizer, setShowBgCustomizer] = useState(false)
  const [hiddenCourses, setHiddenCourses] = useState(() => {
    const saved = localStorage.getItem('hiddenCourses')
    return saved ? JSON.parse(saved) : {}
  })
  const [showCourseManager, setShowCourseManager] = useState(false)
  const [showBounceCards, setShowBounceCards] = useState(() => {
    const saved = localStorage.getItem('showBounceCards')
    return saved !== null ? JSON.parse(saved) : true // Default to true
  })
  const [backgroundImage, setBackgroundImage] = useState(() => {
    const MOUNTAIN = 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=1920&q=80'
    const NETWORK = 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=1920&q=80'
    const saved = localStorage.getItem('backgroundImage')

    // One-time switch: Network was the old default, so move those users to Mountain Peak.
    // The flag lets anyone who picks Network again afterwards keep it.
    if (!localStorage.getItem('bgMigratedFromNetwork')) {
      localStorage.setItem('bgMigratedFromNetwork', 'true')
      if (saved === NETWORK) {
        localStorage.setItem('backgroundImage', MOUNTAIN)
        return MOUNTAIN
      }
    }

    // Default to Mountain Peak; any other saved choice (including '' for solid dark) is kept
    return saved ?? MOUNTAIN
  })
  const [customCourseNames, setCustomCourseNames] = useState(() => {
    const saved = localStorage.getItem('customCourseNames')
    return saved ? JSON.parse(saved) : {}
  })
  const [showNameEditor, setShowNameEditor] = useState(false)
  const [userInfo, setUserInfo] = useState({ name: 'Anonymous', id: null })
  const [assignmentSearch, setAssignmentSearch] = useState('')
  const [showAssignmentSearch, setShowAssignmentSearch] = useState(false)
  const [showCalculatePrompt, setShowCalculatePrompt] = useState(false)
  const [selectedAssignmentDetail, setSelectedAssignmentDetail] = useState(null)
  const [showAssignmentDetail, setShowAssignmentDetail] = useState(false)
  const presetBackgrounds = [
    { name: 'Solid Dark', url: '' },
    { name: 'Mountain Peak', url: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=1920&q=80' },
    { name: 'Ocean Waves', url: 'https://images.unsplash.com/photo-1505142468610-359e7d316be0?w=1920&q=80' },
    { name: 'Turquoise Lake', url: 'https://images.unsplash.com/photo-1501785888041-af3ef285b470?w=1920&q=80' },
    { name: 'Alpine Valley', url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=1920&q=80' },
    { name: 'Yosemite Dawn', url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=1920&q=80' },
    { name: 'Snowy Summits', url: 'https://images.unsplash.com/photo-1454496522488-7a8e488e8606?w=1920&q=80' },
    { name: 'Misty Hills', url: 'https://images.unsplash.com/photo-1500534314209-a25ddb2bd429?w=1920&q=80' },
    // Mostly white photos get a darker tint so text and grade colors stay readable
    { name: 'Poppy Meadow', url: 'https://images.unsplash.com/photo-1465146344425-f00d5f5c8f07?w=1920&q=80', dim: 0.6 },
    { name: 'Rolling Hills', url: 'https://images.unsplash.com/photo-1501854140801-50d01698950b?w=1920&q=80' },
    { name: 'Lakeside Cabin', url: 'https://images.unsplash.com/photo-1470770841072-f978cf4d019e?w=1920&q=80' },
    { name: 'Above the Clouds', url: 'https://images.unsplash.com/photo-1458668383970-8ddd3927deed?w=1920&q=80', dim: 0.55 },
    { name: 'Forest Path', url: 'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=1920&q=80' },
    { name: 'Desert Dunes', url: 'https://images.unsplash.com/photo-1509316785289-025f5b846b35?w=1920&q=80' },
    { name: 'Northern Lights', url: 'https://images.unsplash.com/photo-1531366936337-7c912a4589a7?w=1920&q=80' },
  ]

  const changeBackground = (url) => {
    setBackgroundImage(url)
    localStorage.setItem('backgroundImage', url)
    
    // Apply background with mobile fallback; bright presets can ask for a darker tint
    const dim = presetBackgrounds.find((bg) => bg.url === url)?.dim ?? 0.42
    const backgroundStyle = url 
      ? `linear-gradient(rgba(8, 12, 20, ${dim}), rgba(8, 12, 20, ${dim})), url('${url}')`
      : 'none'
    
    document.body.style.backgroundImage = backgroundStyle
    document.body.style.backgroundSize = 'cover'
    document.body.style.backgroundPosition = 'center'
    document.body.style.backgroundAttachment = 'fixed'
    document.body.style.backgroundColor = '#10141c' // Matches --page
  }

  // Helper function to get display name (custom or original)
  const getDisplayName = (course) => {
    return customCourseNames[course.id] || course.name
  }

  // Normalize a Canvas grading scheme into [{ name, cutoff }] sorted high→low.
  // Canvas stores cutoffs as decimals (0.82 = 82%) in either [name, value] or {name, value} form.
  const normalizeGradingScheme = (gradingScheme) => {
    if (!Array.isArray(gradingScheme) || gradingScheme.length === 0) {
      return DEFAULT_GRADING_SCALE
    }
    const normalized = gradingScheme
      .map((entry) => {
        const name = Array.isArray(entry) ? entry[0] : entry?.name
        const value = Array.isArray(entry) ? entry[1] : entry?.value
        if (name === undefined || value === undefined || isNaN(parseFloat(value))) return null
        // Round to avoid float noise like 0.07 * 100 = 7.000000000000001
        return { name: String(name), cutoff: Math.round(parseFloat(value) * 100 * 10000) / 10000 }
      })
      .filter(Boolean)
      .sort((a, b) => b.cutoff - a.cutoff)
    return normalized.length > 0 ? normalized : DEFAULT_GRADING_SCALE
  }

  // Find the letter for a score, plus its cutoff and the next letter up
  const getLetterGradeInfo = (score, gradingScheme) => {
    if (score === null || score === undefined || isNaN(score)) return null
    const scale = normalizeGradingScheme(gradingScheme)
    const rounded = Math.round(score * 100) / 100 // Canvas compares at 2 decimals
    const idx = scale.findIndex((entry) => rounded >= entry.cutoff)
    const i = idx === -1 ? scale.length - 1 : idx
    return {
      letter: scale[i].name,
      cutoff: scale[i].cutoff,
      next: i > 0 ? scale[i - 1] : null
    }
  }

  // Update custom course name
  const updateCourseName = (courseId, newName) => {
    const updatedNames = { ...customCourseNames }
    if (newName.trim() === '') {
      delete updatedNames[courseId]
    } else {
      updatedNames[courseId] = newName.trim()
    }
    setCustomCourseNames(updatedNames)
    localStorage.setItem('customCourseNames', JSON.stringify(updatedNames))
  }

  // Open assignment detail view
  const openAssignmentDetail = (assignment, submission, groupName, index) => {
    setSelectedAssignmentDetail({
      assignment,
      submission,
      groupName,
      index,
      pointsPossible: assignment?.points_possible || 0,
      score: submission?.score,
      gradedAt: submission?.graded_at,
      submittedAt: submission?.submitted_at,
      comments: submission?.submission_comments || [],
      htmlUrl: assignment?.html_url
    })
    setShowAssignmentDetail(true)
  }

  const handleCustomImage = (e) => {
    const file = e.target.files?.[0]
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        alert('Image size should be less than 5MB')
        return
      }
      const reader = new FileReader()
      reader.onload = (event) => {
        const result = event.target?.result
        if (result && typeof result === 'string') {
          changeBackground(result)
          setShowBgCustomizer(false)
        }
      }
      reader.onerror = () => {
        alert('Failed to read image file')
      }
      reader.readAsDataURL(file)
    }
  }

  useEffect(() => {
    // Apply saved background on load
    if (backgroundImage) {
      changeBackground(backgroundImage)
    }
  }, [])

  // Detect if device is mobile
  const isMobile = () => {
    return window.innerWidth <= 768 || /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)
  }

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: isMobile() ? 50 : 8, // Require more movement on mobile to prevent accidental drags
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  const handleDragEnd = (event) => {
    const { active, over } = event

    if (active.id !== over.id) {
      setCourses((items) => {
        const oldIndex = items.findIndex((item) => item.id === active.id)
        const newIndex = items.findIndex((item) => item.id === over.id)
        const newOrder = arrayMove(items, oldIndex, newIndex)
        
        // Save order to localStorage
        const orderMap = {}
        newOrder.forEach((course, index) => {
          orderMap[course.id] = index
        })
        localStorage.setItem('courseOrder', JSON.stringify(orderMap))
        
        return newOrder
      })
    }
  }

  // Handle browser back/forward buttons
  useEffect(() => {
    const handlePopState = (event) => {
      if (event.state) {
        if (event.state.courseId) {
          // Navigate to specific course (skip adding to history)
          loadCourse(event.state.courseId, true)
        } else if (event.state.page === 'courses') {
          // Navigate back to courses list
          setSelectedCourse(null)
        }
      }
    }

    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [courses])

  // Auto-login if token exists
  useEffect(() => {
    const savedToken = localStorage.getItem('canvasToken')
    const savedUrl = localStorage.getItem('canvasUrl')
    const hasBeenAuthenticated = sessionStorage.getItem('hasBeenAuthenticated')
    
    if (savedToken && savedUrl && !isAuthenticated) {
      setToken(savedToken)
      setCanvasUrl(savedUrl)
      
      // If user has been authenticated this session (refresh), skip loading screen
      if (hasBeenAuthenticated) {
        setIsInitialLoad(false)
      } else {
        setLoading(true) // Show loading for first visit
      }
      
      // Trigger login automatically
      handleLogin({ preventDefault: () => {} })
    }
  }, [])

  const handleLogin = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    setShowSlowLoadingMessage(false)
    setLoadingProgress(0)
    
    // Simulate progress bar - continues slowly even when waiting
    const progressInterval = setInterval(() => {
      setLoadingProgress(prev => {
        if (prev >= 95) return prev // Cap at 95% until actual completion
        // Slow down as we get closer to the cap
        const increment = prev < 60 ? Math.random() * 5 : Math.random() * 2
        return prev + increment
      })
    }, 500) // Slower interval
    
    // Show slow loading message after 3 seconds
    const slowLoadingTimer = setTimeout(() => {
      setShowSlowLoadingMessage(true)
    }, 3000)
    
    try {
      setLoadingProgress(10) // Initial progress
      const response = await fetch('/api/courses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, canvasUrl })
      })

      setLoadingProgress(75) // After fetch completes
      
      if (!response.ok) throw new Error('Invalid token or network error')
      
      const data = await response.json()
      setLoadingProgress(90) // After parsing
      
      // Handle new response format with user info
      const courses = data.courses || data // Fallback for old format
      const user = data.user || { name: 'Anonymous', id: null }
      
      // Store user info
      setUserInfo(user)
      
      // Load saved course order
      const savedOrder = localStorage.getItem('courseOrder')
      if (savedOrder) {
        try {
          const orderMap = JSON.parse(savedOrder)
          const orderedCourses = [...courses].sort((a, b) => {
            const orderA = orderMap[a.id] ?? 999
            const orderB = orderMap[b.id] ?? 999
            return orderA - orderB
          })
          setCourses(orderedCourses)
        } catch {
          setCourses(courses)
        }
      } else {
        setCourses(courses)
      }
      
      setIsAuthenticated(true)
      
      // Save token and Canvas URL to localStorage
      localStorage.setItem('canvasToken', token)
      localStorage.setItem('canvasUrl', canvasUrl)
      
      // Mark that user has been authenticated this session (for refresh detection)
      sessionStorage.setItem('hasBeenAuthenticated', 'true')
      
      // Set initial history state for courses page
      window.history.replaceState({ page: 'courses' }, '', '#courses')
      
      // Fetch upcoming assignments in background
      setLoadingUpcoming(true)
      fetch('/api/upcoming-assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, canvasUrl })
      })
        .then(res => {
          if (res.ok) return res.json()
          throw new Error('Failed to fetch')
        })
        .then(data => {
          setUpcomingAssignments(data || [])
          setLoadingUpcoming(false)
        })
        .catch(err => {
          console.error('Error fetching upcoming:', err)
          setLoadingUpcoming(false)
        })

      // Fetch overdue assignments in background
      setLoadingOverdue(true)
      fetch('/api/overdue-assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, canvasUrl })
      })
        .then(res => {
          if (res.ok) return res.json()
          throw new Error('Failed to fetch')
        })
        .then(data => {
          setOverdueAssignments(data || [])
          setLoadingOverdue(false)
        })
        .catch(err => {
          console.error('Error fetching overdue:', err)
          setLoadingOverdue(false)
        })
    } catch (err) {
      setError(err.message)
    } finally {
      clearInterval(progressInterval)
      clearTimeout(slowLoadingTimer)
      setLoadingProgress(100) // Complete the progress bar
      setTimeout(() => {
        setLoading(false)
        setShowSlowLoadingMessage(false)
        setLoadingProgress(0)
      }, 300) // Brief delay to show 100%
    }
  }

  const loadCourse = async (courseId, skipHistory = false) => {
    setLoading(true)
    setError('')
    setModifications({})
    setDroppedAssignments({})
    setProjectedGrade(null)
    setHypotheticalAssignments({})
    setCustomGroups([])
    setWeightOverrides({})
    setCollapsedCustomGroups({})
    setCourseGradingScheme(null)
    activeCourseIdRef.current = courseId
    setSelectedCourse({ id: courseId, name: 'Loading...', loading: true })

    // Fetch the course's letter-grade cutoffs in the background (non-blocking)
    fetch(`/api/course/${courseId}/grading-scheme`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, canvasUrl })
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const scheme = data?.grading_scheme
        if (Array.isArray(scheme) && scheme.length > 0) {
          // Guard against a slower response landing after the user switched courses
          if (activeCourseIdRef.current === courseId) setCourseGradingScheme(scheme)
        }
      })
      .catch((err) => console.warn('Could not load grading scheme:', err))

    // Get course name for logging
    const courseName = courses.find(c => c.id === courseId)?.name || 'Unknown Course'
    console.log(`📚 Loading course: ${courseName}`)
    
    // Push to browser history (unless navigating via back/forward)
    if (!skipHistory) {
      window.history.pushState(
        { courseId, page: 'course' },
        '',
        `#course/${courseId}`
      )
    }
    
    try {
      const [assignmentsRes, groupsRes] = await Promise.all([
        fetch(`/api/course/${courseId}/assignments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, canvasUrl })
        }),
        fetch(`/api/course/${courseId}/groups`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, canvasUrl })
        })
      ])
      
      if (!assignmentsRes.ok || !groupsRes.ok) {
        throw new Error('Failed to load course data. Please try refreshing.')
      }
      
      let assignmentsData, groupsData
      try {
        assignmentsData = await assignmentsRes.json()
        groupsData = await groupsRes.json()
      } catch (jsonError) {
        console.error('JSON parse error:', jsonError)
        throw new Error('Invalid response from Canvas API. Your session may have expired.')
      }
      
      setAssignments(assignmentsData)
      setAssignmentGroups(groupsData)
      setSelectedCourse(courses.find(c => c.id === courseId))
      
      const gradeRes = await fetch('/api/calculate-grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assignments: assignmentsData,
          assignment_groups: groupsData,
          modifications: {}
        })
      })

      const gradeData = await gradeRes.json()
      setCurrentGrade(gradeData.grade)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // Toggle assignment completion
  const toggleAssignmentCompletion = (assignmentUrl) => {
    setCompletedAssignments(prev => {
      const newCompleted = { ...prev }
      if (newCompleted[assignmentUrl]) {
        delete newCompleted[assignmentUrl]
      } else {
        newCompleted[assignmentUrl] = true
      }
      localStorage.setItem('completedAssignments', JSON.stringify(newCompleted))
      return newCompleted
    })
  }

  // Reset all what-if changes
  const resetAllChanges = () => {
    setModifications({})
    setDroppedAssignments({})
    setHypotheticalAssignments({})
    setCustomGroups([])
    setWeightOverrides({})
    setCollapsedCustomGroups({})
    setProjectedGrade(null)
    setShowCalculatePrompt(false)
  }

  const hasCategoryChanges = customGroups.length > 0 || Object.keys(weightOverrides).length > 0
  const hasAnyChanges = hasCategoryChanges
    || Object.keys(modifications).length > 0
    || Object.keys(droppedAssignments).length > 0
    || Object.keys(hypotheticalAssignments).length > 0

  const parseWeight = (value) => {
    const n = parseFloat(value)
    return Number.isFinite(n) && n > 0 ? n : 0
  }

  // Canvas groups with what-if weights applied, followed by the user's own categories
  const getEffectiveGroups = () => [
    ...assignmentGroups.map(g => (
      weightOverrides[g.id] !== undefined ? { ...g, group_weight: parseWeight(weightOverrides[g.id]) } : g
    )),
    ...customGroups.map(g => ({
      id: g.id,
      name: g.name.trim() || 'New Category',
      group_weight: parseWeight(g.group_weight),
      rules: {},
      isCustom: true
    }))
  ]

  const isWeightedCourse = assignmentGroups.some(g => g.group_weight > 0)

  const addCustomGroup = () => {
    // Custom ids are negative so they can never clash with Canvas group ids
    const id = -Date.now()
    const usedWeight = getEffectiveGroups().reduce((sum, g) => sum + (g.group_weight || 0), 0)
    const remaining = Math.max(0, Math.round((100 - usedWeight) * 100) / 100)
    setCustomGroups(prev => [...prev, {
      id,
      name: '',
      group_weight: isWeightedCourse && remaining > 0 ? String(remaining) : ''
    }])
    // Start the new category with one empty score row to fill in
    setHypotheticalAssignments(prev => ({
      ...prev,
      [id]: [{ id: `hypo-${Date.now()}`, name: '', score: '', pointsPossible: '' }]
    }))
    setShowCalculatePrompt(true)
  }

  const toggleCustomGroup = (id) => {
    setCollapsedCustomGroups(prev => ({ ...prev, [id]: !prev[id] }))
  }

  const updateCustomGroup = (id, field, value) => {
    setCustomGroups(prev => prev.map(g => (g.id === id ? { ...g, [field]: value } : g)))
    setShowCalculatePrompt(true)
  }

  const removeCustomGroup = (id) => {
    setCustomGroups(prev => prev.filter(g => g.id !== id))
    setHypotheticalAssignments(prev => {
      const updated = { ...prev }
      delete updated[id]
      return updated
    })
    setShowCalculatePrompt(true)
  }

  const updateWeightOverride = (group, value) => {
    setWeightOverrides(prev => {
      const updated = { ...prev }
      if (value !== '' && parseFloat(value) === group.group_weight) {
        delete updated[group.id]
      } else {
        updated[group.id] = value
      }
      return updated
    })
    setShowCalculatePrompt(true)
  }

  const handleModification = (index, value) => {
    const newMods = { ...modifications }
    if (value === '' || value === null) {
      delete newMods[index]
    } else {
      newMods[index] = parseFloat(value)
    }
    setModifications(newMods)
    
    // Show calculate prompt when modifications are made
    if (Object.keys(newMods).length > 0 || Object.keys(droppedAssignments).length > 0 || Object.keys(hypotheticalAssignments).length > 0) {
      setShowCalculatePrompt(true)
    } else {
      setShowCalculatePrompt(false)
    }
  }

  const toggleDropAssignment = (index) => {
    setDroppedAssignments(prev => {
      const newDropped = { ...prev }
      if (newDropped[index]) {
        delete newDropped[index]
      } else {
        newDropped[index] = true
      }
      
      // Show calculate prompt when assignments are dropped/restored
      setTimeout(() => {
        if (Object.keys(modifications).length > 0 || Object.keys(newDropped).length > 0 || Object.keys(hypotheticalAssignments).length > 0) {
          setShowCalculatePrompt(true)
        } else {
          setShowCalculatePrompt(false)
        }
      }, 0)
      
      return newDropped
    })
  }

  const addHypotheticalAssignment = (groupId) => {
    const newId = `hypo-${Date.now()}`
    setHypotheticalAssignments(prev => ({
      ...prev,
      [groupId]: [...(prev[groupId] || []), { id: newId, name: '', score: '', pointsPossible: '' }]
    }))
  }

  const updateHypotheticalAssignment = (groupId, assignmentId, field, value) => {
    setHypotheticalAssignments(prev => {
      const updated = {
        ...prev,
        [groupId]: prev[groupId].map(a => 
          a.id === assignmentId ? { ...a, [field]: value } : a
        )
      }
      
      // Show calculate prompt when hypothetical assignments are updated
      setTimeout(() => {
        if (Object.keys(modifications).length > 0 || Object.keys(droppedAssignments).length > 0 || Object.keys(updated).length > 0) {
          setShowCalculatePrompt(true)
        } else {
          setShowCalculatePrompt(false)
        }
      }, 0)
      
      return updated
    })
  }

  const removeHypotheticalAssignment = (groupId, assignmentId) => {
    setHypotheticalAssignments(prev => {
      const updated = {
        ...prev,
        [groupId]: prev[groupId].filter(a => a.id !== assignmentId)
      }
      
      // Show calculate prompt when hypothetical assignments are removed
      setTimeout(() => {
        if (Object.keys(modifications).length > 0 || Object.keys(droppedAssignments).length > 0 || Object.keys(updated).length > 0) {
          setShowCalculatePrompt(true)
        } else {
          setShowCalculatePrompt(false)
        }
      }, 0)
      
      return updated
    })
  }

  const calculateProjectedGrade = async () => {
    setLoading(true)
    try {
      // Filter out dropped assignments and merge hypothetical assignments
      // What-if scores are keyed by position in `assignments`, so apply them here,
      // before dropped rows are removed and the positions shift.
      const allAssignments = []
      assignments.forEach((submission, index) => {
        if (droppedAssignments[index]) return
        const whatIf = modifications[index]
        allAssignments.push(Number.isFinite(whatIf) ? { ...submission, score: whatIf } : submission)
      })

      Object.entries(hypotheticalAssignments).forEach(([groupId, hypoAssignments]) => {
        hypoAssignments.forEach(hypo => {
          if (hypo.score !== '' && hypo.pointsPossible !== '') {
            allAssignments.push({
              assignment: {
                assignment_group_id: parseInt(groupId),
                points_possible: parseFloat(hypo.pointsPossible),
                name: hypo.name || 'Hypothetical Assignment'
              },
              score: parseFloat(hypo.score)
            })
          }
        })
      })

      const response = await fetch('/api/calculate-grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assignments: allAssignments,
          assignment_groups: getEffectiveGroups(),
          modifications: {}
        })
      })

      const data = await response.json()
      setProjectedGrade(data.grade)
      setShowCalculatePrompt(false) // Hide prompt after successful calculation
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const groupedAssignments = () => {
    const grouped = {}
    const groupMap = {}

    getEffectiveGroups().forEach(g => {
      groupMap[g.id] = g
      grouped[g.id] = []
    })

    assignments.forEach((s, index) => {
      const assignment = s.assignment || {}
      const groupId = assignment.assignment_group_id
      if (groupId && grouped[groupId]) {
        grouped[groupId].push({ ...s, index })
      }
    })
    
    return { grouped, groupMap }
  }

  if (!isAuthenticated) {
    // Show loading screen only on initial load (not on refresh)
    if (loading && localStorage.getItem('canvasToken') && isInitialLoad) {
      return (
        <div className="container">
          <div className="auto-login-loading">
            <div className="loading-spinner"></div>
            <h2>Welcome back!</h2>
            <p>Loading your Canvas data...</p>
            <div className="progress-container">
              <div className="progress-bar">
                <div 
                  className="progress-fill" 
                  style={{ width: `${loadingProgress}%` }}
                ></div>
              </div>
              <div className="progress-text">
                {loadingProgress < 40 && 'Connecting to Canvas...'}
                {loadingProgress >= 40 && loadingProgress < 75 && 'Loading your courses...'}
                {loadingProgress >= 75 && loadingProgress < 95 && 'Processing data...'}
                {loadingProgress >= 95 && loadingProgress < 100 && 'Almost there...'}
                {loadingProgress >= 100 && 'Complete!'}
              </div>
            </div>
            {showSlowLoadingMessage && (
              <div className="slow-loading-message">
                The server may be waking up from inactivity. This can slow down the first load.
              </div>
            )}
          </div>
        </div>
      )
    }
    
    // On refresh, show nothing (blank screen) while loading
    if (loading && localStorage.getItem('canvasToken') && !isInitialLoad) {
      return null
    }

    return (
      <div className="container">
        <div className="login-card">
          <h1>Canvas Plus</h1>
          <div className="instructions">
            <p>To get your Canvas API token:</p>
            <ol>
              <li>Log into Canvas</li>
              <li>Go to Account → Settings</li>
              <li>Scroll to "Approved Integrations"</li>
              <li>Click "+ New Access Token"</li>
              <li>Copy the token</li>
            </ol>
          </div>
          <form onSubmit={handleLogin}>
            <input
              type="text"
              placeholder="Canvas URL (e.g., school.instructure.com)"
              value={canvasUrl}
              onChange={(e) => setCanvasUrl(e.target.value.replace(/^https?:\/\//, '').replace(/\/$/, ''))}
              required
            />
            <input
              type="password"
              placeholder="Enter your Canvas API token"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              required
            />
            <button type="submit" disabled={loading}>
              {loading ? 'Connecting...' : 'Connect to Canvas'}
            </button>
          </form>
          {loading && (
            <div className="progress-container">
              <div className="progress-bar">
                <div 
                  className="progress-fill" 
                  style={{ width: `${loadingProgress}%` }}
                ></div>
              </div>
              <div className="progress-text">
                {loadingProgress < 40 && 'Connecting to Canvas...'}
                {loadingProgress >= 40 && loadingProgress < 75 && 'Loading your courses...'}
                {loadingProgress >= 75 && loadingProgress < 95 && 'Processing data...'}
                {loadingProgress >= 95 && loadingProgress < 100 && 'Almost there...'}
                {loadingProgress >= 100 && 'Complete!'}
              </div>
            </div>
          )}
          {showSlowLoadingMessage && (
            <div className="slow-loading-message">
              The server may be waking up from inactivity. This can slow down the first load.
            </div>
          )}
          {error && <div className="error">{error}</div>}
          <a
            href="https://about.usecanvascalc.com"
            target="_blank"
            rel="noopener noreferrer"
            className="marketing-link"
          >
            Learn more at about.usecanvascalc.com →
          </a>
        </div>
      </div>
    )
  }

  if (!selectedCourse) {
    return (
      <div className="container">
        <div className="header">
          <h1>Your Courses</h1>
          <div className="header-buttons">
            <button onClick={() => setShowNameEditor(true)} className="edit-names-btn">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                <path d="m18.5 2.5 a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
              </svg>
              Edit Names
            </button>
            <button onClick={() => {
              setIsAuthenticated(false)
              localStorage.removeItem('canvasToken')
              localStorage.removeItem('canvasUrl')
              setToken('')
              setCanvasUrl('cuhsd.instructure.com')
            }} className="logout-btn">
              Logout
            </button>
          </div>
        </div>

        {isMobile() ? (
          // On mobile, render course cards without drag-and-drop
          <div className="courses-grid">
            {courses.map(course => (
              <div
                key={course.id}
                className="course-card"
                onClick={() => loadCourse(course.id)}
              >
                <h3>{getDisplayName(course)}</h3>
                {course.current_score !== null ? (
                  <div className="grade">
                    <span className={`grade-letter ${gradeBandClass(course.current_grade)}`}>{course.current_grade}</span>
                    <span className="grade-percent">
                      <CountUp
                        from={0}
                        to={course.current_score}
                        duration={1}
                        className="count-up-text"
                      />%
                    </span>
                  </div>
                ) : (
                  <div className="no-grade">No grade yet</div>
                )}
              </div>
            ))}
          </div>
        ) : (
          // On desktop, render with drag-and-drop functionality
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={courses.map(c => c.id)}
              strategy={rectSortingStrategy}
            >
              <div className="courses-grid">
                {courses.map(course => (
                  <SortableCourseCard
                    key={course.id}
                    course={course}
                    displayName={getDisplayName(course)}
                    onClick={() => loadCourse(course.id)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}

        {(loadingUpcoming || loadingOverdue || upcomingAssignments.length > 0 || overdueAssignments.length > 0) && (
          <div className="assignments-section">
            <div className="assignments-tabs">
              <button 
                className={`tab-btn ${assignmentsTab === 'upcoming' ? 'active' : ''}`}
                onClick={() => setAssignmentsTab('upcoming')}
              >
                📋 Upcoming ({upcomingAssignments.filter(a => !completedAssignments[a.html_url]).length})
              </button>
              <button 
                className={`tab-btn ${assignmentsTab === 'overdue' ? 'active' : ''}`}
                onClick={() => setAssignmentsTab('overdue')}
              >
                ⚠️ Overdue ({overdueAssignments.filter(a => !completedAssignments[a.html_url]).length})
              </button>
            </div>

            <div className="tab-content">
              {assignmentsTab === 'upcoming' && (
                <div className="upcoming-tab">
                  {loadingUpcoming && (
                    <div className="loading-assignments">Loading upcoming assignments...</div>
                  )}
                  {!loadingUpcoming && upcomingAssignments.length === 0 && (
                    <div className="no-assignments">No upcoming assignments found</div>
                  )}
                  {!loadingUpcoming && upcomingAssignments.length > 0 && (
                    <div className="assignments-list">
                      {upcomingAssignments
                        .sort((a, b) => {
                          // Sort completed assignments to bottom
                          const aCompleted = completedAssignments[a.html_url] || false
                          const bCompleted = completedAssignments[b.html_url] || false
                          if (aCompleted && !bCompleted) return 1
                          if (!aCompleted && bCompleted) return -1
                          // Otherwise sort by due date
                          return new Date(a.due_at) - new Date(b.due_at)
                        })
                        .map((assignment, index) => {
                        const dueDate = new Date(assignment.due_at)
                        const now = new Date()
                        const daysUntil = Math.ceil((dueDate - now) / (1000 * 60 * 60 * 24))
                        const isUrgent = daysUntil <= 2
                        const isCompleted = completedAssignments[assignment.html_url] || false
                        
                        return (
                          <div key={index} className={`assignment-item ${isUrgent ? 'urgent' : ''} ${isCompleted ? 'completed' : ''}`}>
                            <label className="assignment-checkbox" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={isCompleted}
                                onChange={() => toggleAssignmentCompletion(assignment.html_url)}
                              />
                            </label>
                            <div className="assignment-info">
                              <div className="assignment-course">{assignment.course_name}</div>
                              <div className="assignment-name">{assignment.assignment_name}</div>
                              <div className="assignment-meta">
                                <span className="assignment-points">{assignment.points_possible} pts</span>
                                <span className="assignment-due">
                                  {isUrgent ? '' : ''}
                                  Due {dueDate.toLocaleDateString()} at {dueDate.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                                </span>
                              </div>
                            </div>
                            {assignment.html_url && (
                              <a 
                                href={assignment.html_url} 
                                target="_blank" 
                                rel="noopener noreferrer"
                                className="view-btn"
                                onClick={(e) => e.stopPropagation()}
                              >
                                View
                              </a>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}

              {assignmentsTab === 'overdue' && (
                <div className="overdue-tab">
                  {loadingOverdue && (
                    <div className="loading-assignments">Loading overdue assignments...</div>
                  )}
                  {!loadingOverdue && overdueAssignments.length === 0 && (
                    <div className="no-assignments">No overdue assignments found! 🎉</div>
                  )}
                  {!loadingOverdue && overdueAssignments.length > 0 && (
                    <div className="assignments-list">
                      {overdueAssignments
                        .sort((a, b) => {
                          // Sort completed assignments to bottom
                          const aCompleted = completedAssignments[a.html_url] || false
                          const bCompleted = completedAssignments[b.html_url] || false
                          if (aCompleted && !bCompleted) return 1
                          if (!aCompleted && bCompleted) return -1
                          // Otherwise sort by due date (most recent first)
                          return new Date(b.due_at) - new Date(a.due_at)
                        })
                        .map((assignment, index) => {
                        const dueDate = new Date(assignment.due_at)
                        const lockDate = assignment.lock_at ? new Date(assignment.lock_at) : null
                        const now = new Date()
                        const isLocked = assignment.is_locked
                        const isCompleted = completedAssignments[assignment.html_url] || false
                        
                        return (
                          <div key={index} className={`assignment-item overdue ${isLocked ? 'locked' : ''} ${isCompleted ? 'completed' : ''}`}>
                            <label className="assignment-checkbox" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={isCompleted}
                                onChange={() => toggleAssignmentCompletion(assignment.html_url)}
                              />
                            </label>
                            <div className="assignment-info">
                              <div className="assignment-course">{assignment.course_name}</div>
                              <div className="assignment-name">
                                {assignment.assignment_name}
                                {isLocked && <span className="locked-badge">🔒 Locked</span>}
                              </div>
                              <div className="assignment-meta">
                                <span className="assignment-points">{assignment.points_possible} pts</span>
                                <span className="assignment-overdue">
                                  Was due {dueDate.toLocaleDateString()} at {dueDate.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                                  <span className="days-overdue">({assignment.days_overdue} days ago)</span>
                                </span>
                                {lockDate && (
                                  <span className="lock-info">
                                    {isLocked ? 
                                      `🔒 Locked ${lockDate.toLocaleDateString()}` : 
                                      `⏰ Locks ${lockDate.toLocaleDateString()}`
                                    }
                                  </span>
                                )}
                              </div>
                            </div>
                            {assignment.html_url && !isLocked && (
                              <a 
                                href={assignment.html_url} 
                                target="_blank" 
                                rel="noopener noreferrer"
                                className="view-btn"
                                onClick={(e) => e.stopPropagation()}
                              >
                                View
                              </a>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Background Customizer Corner Button */}
        <button 
          className="bg-customizer-tab"
          onClick={() => setShowBgCustomizer(!showBgCustomizer)}
          title="Customize Background"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
            <circle cx="8.5" cy="8.5" r="1.5"/>
            <polyline points="21 15 16 10 5 21"/>
          </svg>
        </button>
        
        {/* Background Customizer Overlay */}
        {showBgCustomizer && (
          <>
            <div className="bg-overlay" onClick={() => setShowBgCustomizer(false)}></div>
            <div className="bg-customizer-panel">
              <div className="bg-panel-header">
                <h3>Customize Background</h3>
                <button onClick={() => setShowBgCustomizer(false)} className="close-panel-btn">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18"/>
                    <line x1="6" y1="6" x2="18" y2="18"/>
                  </svg>
                </button>
              </div>
              <div className="bg-panel-content">
                <div className="bg-section">
                  <h4>Preset Backgrounds</h4>
                  <div className="bg-presets-grid">
                    {presetBackgrounds.map((bg) => (
                      <button
                        key={bg.name}
                        onClick={() => changeBackground(bg.url)}
                        className={`bg-preset-card ${backgroundImage === bg.url ? 'active' : ''}`}
                      >
                        <div 
                          className="bg-preview" 
                          style={{
                            // Small preview image so the picker doesn't load every full-size photo
                            backgroundImage: bg.url ? `url('${bg.url.replace('w=1920', 'w=400')}')` : 'none', backgroundColor: 'var(--page)'
                          }}
                        ></div>
                        <span className="bg-preset-name">{bg.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="bg-section">
                  <h4>Custom Image</h4>
                  <label htmlFor="custom-bg" className="custom-bg-upload">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                      <polyline points="17 8 12 3 7 8"/>
                      <line x1="12" y1="3" x2="12" y2="15"/>
                    </svg>
                    <span>Upload Image</span>
                  </label>
                  <input
                    id="custom-bg"
                    type="file"
                    accept="image/*"
                    onChange={handleCustomImage}
                    style={{ display: 'none' }}
                  />
                </div>
              </div>
            </div>
          </>
        )}

        {/* Course Name Editor Modal */}
        {showNameEditor && (
          <>
            <div className="bg-overlay" onClick={() => setShowNameEditor(false)}></div>
            <div className="name-editor-modal">
              <div className="modal-header">
                <h3>Edit Course Names</h3>
                <button onClick={() => setShowNameEditor(false)} className="close-modal-btn">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18"/>
                    <line x1="6" y1="6" x2="18" y2="18"/>
                  </svg>
                </button>
              </div>
              <div className="modal-content">
                <p className="modal-hint">
                  Customize how your course names appear throughout the app. Leave blank to use the original Canvas name.
                </p>
                <div className="course-name-list">
                  {courses.map(course => (
                    <div key={course.id} className="course-name-item">
                      <div className="course-info">
                        <div className="original-name">{course.name}</div>
                        {course.current_grade && (
                          <div className="course-grade">{course.current_grade} ({course.current_score}%)</div>
                        )}
                      </div>
                      <div className="name-input-container">
                        <input
                          type="text"
                          placeholder="Custom display name (optional)"
                          value={customCourseNames[course.id] || ''}
                          onChange={(e) => updateCourseName(course.id, e.target.value)}
                          className="course-name-input"
                        />
                        {customCourseNames[course.id] && (
                          <button
                            onClick={() => updateCourseName(course.id, '')}
                            className="clear-name-btn"
                            title="Reset to original name"
                          >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <line x1="18" y1="6" x2="6" y2="18"/>
                              <line x1="6" y1="6" x2="18" y2="18"/>
                            </svg>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="name-editor-actions">
                  <button onClick={() => setShowNameEditor(false)} className="done-btn">
                    Done
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    )
  }

  const { grouped, groupMap } = groupedAssignments()

  // Toggle bounce cards visibility
  const toggleBounceCards = () => {
    setShowBounceCards(prev => {
      const newValue = !prev
      localStorage.setItem('showBounceCards', JSON.stringify(newValue))
      return newValue
    })
  }

  // Toggle course visibility in bounce cards
  const toggleCourseVisibility = (courseId) => {
    setHiddenCourses(prev => {
      const newHidden = { ...prev }
      if (newHidden[courseId]) {
        delete newHidden[courseId]
      } else {
        newHidden[courseId] = true
      }
      localStorage.setItem('hiddenCourses', JSON.stringify(newHidden))
      return newHidden
    })
  }

  // Prepare cards for BounceCards component - filter out hidden courses
  const visibleCourses = courses.filter(course => !hiddenCourses[course.id])
  const bounceCardData = visibleCourses.map(course => ({
    id: course.id,
    name: getDisplayName(course),
    grade: course.current_grade,
    score: course.current_score,
    isActive: course.id === selectedCourse?.id
  }));

  // Dynamically generate transform styles based on number of courses
  const generateTransformStyles = (count) => {
    if (count === 0) return [];
    if (count === 1) return ['rotate(0deg)'];
    
    const styles = [];
    const spacing = 90; // pixels between cards
    const maxRotation = 3; // degrees - reduced for more subtle curve
    const centerIndex = (count - 1) / 2;
    
    for (let i = 0; i < count; i++) {
      const offset = i - centerIndex;
      const translateX = offset * spacing;
      const rotation = (offset / centerIndex) * maxRotation;
      styles.push(`rotate(${rotation.toFixed(1)}deg) translate(${translateX}px)`);
    }
    
    return styles;
  };

  const transformStyles = generateTransformStyles(bounceCardData.length);

  // Letter grades for the course view's Current / Projected boxes
  const currentLetterInfo = getLetterGradeInfo(currentGrade, courseGradingScheme)
  const projectedLetterInfo = projectedGrade !== null
    ? getLetterGradeInfo(projectedGrade, courseGradingScheme)
    : null

  // "A starts at 82% · 1.4% to A+" line under a grade box
  const renderLetterCutoff = (info, score) => {
    if (!info) return null
    const toNext = info.next ? Math.max(0, info.next.cutoff - score) : null
    return (
      <div className="grade-letter-cutoff">
        {info.letter} starts at {info.cutoff}%
        {info.next && ` · ${toNext.toFixed(2)}% to ${info.next.name} (${info.next.cutoff}%)`}
        {!courseGradingScheme && ' · default scale'}
      </div>
    )
  }

  return (
    <div className="container">
      <div className="header">
        <button onClick={() => {
          setSelectedCourse(null)
          window.history.pushState({ page: 'courses' }, '', '#courses')
        }} className="back-btn">
          ← Back to Courses
        </button>
        <h1>{getDisplayName(selectedCourse)}</h1>
        {courses.length > 1 && (
          <>
            <button 
              onClick={toggleBounceCards} 
              className={`toggle-cards-btn ${showBounceCards ? 'active' : ''}`}
              title={showBounceCards ? 'Hide course cards' : 'Show course cards'}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="3" width="7" height="7" rx="1"/>
                <rect x="14" y="3" width="7" height="7" rx="1"/>
                <rect x="14" y="14" width="7" height="7" rx="1"/>
                <rect x="3" y="14" width="7" height="7" rx="1"/>
              </svg>
              <span>{showBounceCards ? 'Hide' : 'Show'} Cards</span>
            </button>
            {showBounceCards && (
              <button onClick={() => setShowCourseManager(!showCourseManager)} className="manage-courses-btn">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="1"/>
                  <circle cx="12" cy="5" r="1"/>
                  <circle cx="12" cy="19" r="1"/>
                </svg>
                <span>Manage</span>
              </button>
            )}
          </>
        )}
      </div>

      {/* Course Manager Modal */}
      {showCourseManager && (
        <>
          <div className="bg-overlay" onClick={() => setShowCourseManager(false)}></div>
          <div className="course-manager-modal">
            <div className="modal-header">
              <h3>Manage Course Cards</h3>
              <button onClick={() => setShowCourseManager(false)} className="close-modal-btn">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18"/>
                  <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>
            <div className="modal-content">
              <p className="modal-hint">Select which courses are shown in the cards</p>
              <div className="course-list">
                {courses.map(course => (
                  <label key={course.id} className="course-toggle">
                    <input
                      type="checkbox"
                      checked={!hiddenCourses[course.id]}
                      onChange={() => toggleCourseVisibility(course.id)}
                    />
                    <span className="course-toggle-name">{getDisplayName(course)}</span>
                    {course.current_grade && (
                      <span className="course-toggle-grade">{course.current_grade} ({course.current_score}%)</span>
                    )}
                  </label>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {/* BounceCards for switching between courses */}
      {!loading && showBounceCards && bounceCardData.length > 1 && (
        <BounceCards
          cards={bounceCardData}
          containerWidth={Math.min(800, 200 + bounceCardData.length * 90)}
          containerHeight={280}
          animationDelay={0.3}
          animationStagger={0.08}
          easeType="elastic.out(1, 0.5)"
          transformStyles={transformStyles}
          enableHover={true}
          onCardClick={(card) => {
            if (card.id !== selectedCourse?.id) {
              loadCourse(card.id);
            }
          }}
        />
      )}

      {loading && (
        <div className="loading-overlay">
          <div className="loading-spinner"></div>
          <div className="loading-text">Loading course data...</div>
          <div className="loading-watermark">
            Made by Sahaj Khandelwal
            <span className="watermark-separator">•</span>
            <button onClick={() => setShowFeedback(true)} className="feedback-link">
              Send Feedback
            </button>
          </div>
        </div>
      )}

      {/* Feedback Modal */}
      {showFeedback && (
        <>
          <div className="bg-overlay" onClick={() => setShowFeedback(false)}></div>
          <div className="feedback-modal">
            <div className="modal-header">
              <h3>Send Feedback</h3>
              <button onClick={() => setShowFeedback(false)} className="close-modal-btn">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18"/>
                  <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>
            <div className="modal-content">
              {!feedbackSubmitted ? (
                <>
                  <p className="modal-hint">
                    Have a suggestion, found a bug, or just want to say hi? Let me know!
                  </p>
                  <textarea
                    className="feedback-textarea"
                    placeholder="Your feedback here..."
                    value={feedbackText}
                    onChange={(e) => setFeedbackText(e.target.value)}
                    rows={6}
                  />
                  <div className="feedback-actions">
                    <button 
                      onClick={() => {
                        setShowFeedback(false)
                        setFeedbackText('')
                      }} 
                      className="cancel-btn"
                    >
                      Cancel
                    </button>
                    <button 
                      onClick={async () => {
                        if (feedbackText.trim() && !feedbackLoading) {
                          setFeedbackLoading(true)
                          try {
                            const response = await fetch('/api/feedback', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ 
                                feedback: feedbackText,
                                email: userInfo.name || 'Anonymous',
                                userId: userInfo.id
                              })
                            })
                            
                            if (response.ok) {
                              setFeedbackSubmitted(true)
                              setTimeout(() => {
                                setShowFeedback(false)
                                setFeedbackSubmitted(false)
                                setFeedbackText('')
                                setFeedbackLoading(false)
                              }, 2000)
                            } else {
                              alert('Failed to send feedback. Please try again.')
                              setFeedbackLoading(false)
                            }
                          } catch (error) {
                            console.error('Error sending feedback:', error)
                            alert('Failed to send feedback. Please try again.')
                            setFeedbackLoading(false)
                          }
                        }
                      }}
                      className="submit-btn"
                      disabled={!feedbackText.trim() || feedbackLoading}
                    >
                      {feedbackLoading ? 'Sending...' : 'Send Feedback'}
                    </button>
                  </div>
                </>
              ) : (
                <div className="feedback-success">
                  <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="2">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
                    <polyline points="22 4 12 14.01 9 11.01"/>
                  </svg>
                  <h4>Thank you!</h4>
                  <p>Your feedback has been sent.</p>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Assignment Detail Modal */}
      {showAssignmentDetail && selectedAssignmentDetail && (
        <>
          <div className="bg-overlay" onClick={() => setShowAssignmentDetail(false)}></div>
          <div className="assignment-detail-modal">
            <div className="modal-header">
              <h3>{selectedAssignmentDetail.assignment?.name || 'Assignment Details'}</h3>
              <button onClick={() => setShowAssignmentDetail(false)} className="close-modal-btn">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18"/>
                  <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>
            <div className="assignment-detail-content">
              <div className="assignment-detail-main">
                <div className="assignment-detail-section">
                  <h4>Assignment Information</h4>
                  <div className="detail-grid">
                    <div className="detail-item">
                      <label>Course Category</label>
                      <span>{selectedAssignmentDetail.groupName}</span>
                    </div>
                    <div className="detail-item">
                      <label>Points Possible</label>
                      <span>{selectedAssignmentDetail.pointsPossible}</span>
                    </div>
                    <div className="detail-item">
                      <label>Current Score</label>
                      <span>
                        {selectedAssignmentDetail.score !== null ? (
                          <>
                            {selectedAssignmentDetail.score} / {selectedAssignmentDetail.pointsPossible}
                            {selectedAssignmentDetail.pointsPossible > 0 && (
                              <span className="detail-percentage">
                                ({((selectedAssignmentDetail.score / selectedAssignmentDetail.pointsPossible) * 100).toFixed(2)}%)
                              </span>
                            )}
                          </>
                        ) : (
                          'Not graded'
                        )}
                      </span>
                    </div>
                    {modifications[selectedAssignmentDetail.index] !== undefined && (
                      <div className="detail-item">
                        <label>Modified Score</label>
                        <span className="modified-score">
                          {modifications[selectedAssignmentDetail.index]} / {selectedAssignmentDetail.pointsPossible}
                          {selectedAssignmentDetail.pointsPossible > 0 && (
                            <span className="detail-percentage">
                              ({((modifications[selectedAssignmentDetail.index] / selectedAssignmentDetail.pointsPossible) * 100).toFixed(2)}%)
                            </span>
                          )}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {selectedAssignmentDetail.assignment?.description && (
                  <div className="assignment-detail-section">
                    <h4>Description</h4>
                    <div 
                      className="assignment-description"
                      dangerouslySetInnerHTML={{ __html: selectedAssignmentDetail.assignment.description }}
                    />
                  </div>
                )}

                <div className="assignment-detail-section">
                  <h4>Timeline</h4>
                  <div className="timeline-grid">
                    {selectedAssignmentDetail.assignment?.due_at && (
                      <div className="timeline-item">
                        <div className="timeline-icon">📅</div>
                        <div className="timeline-content">
                          <label>Due Date</label>
                          <span>{new Date(selectedAssignmentDetail.assignment.due_at).toLocaleString()}</span>
                        </div>
                      </div>
                    )}
                    {selectedAssignmentDetail.submittedAt && (
                      <div className="timeline-item">
                        <div className="timeline-icon">📤</div>
                        <div className="timeline-content">
                          <label>Submitted</label>
                          <span>{new Date(selectedAssignmentDetail.submittedAt).toLocaleString()}</span>
                        </div>
                      </div>
                    )}
                    {selectedAssignmentDetail.gradedAt && (
                      <div className="timeline-item">
                        <div className="timeline-icon">✅</div>
                        <div className="timeline-content">
                          <label>Graded</label>
                          <span>{new Date(selectedAssignmentDetail.gradedAt).toLocaleString()}</span>
                        </div>
                      </div>
                    )}
                    {selectedAssignmentDetail.assignment?.lock_at && (
                      <div className="timeline-item">
                        <div className="timeline-icon">🔒</div>
                        <div className="timeline-content">
                          <label>Locks</label>
                          <span>{new Date(selectedAssignmentDetail.assignment.lock_at).toLocaleString()}</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {selectedAssignmentDetail.comments && selectedAssignmentDetail.comments.length > 0 && (
                  <div className="assignment-detail-section">
                    <h4>Comments</h4>
                    <div className="comments-list">
                      {selectedAssignmentDetail.comments.map((comment, idx) => (
                        <div key={idx} className="comment-item">
                          <div className="comment-author">{comment.author_name}</div>
                          <div className="comment-text">{comment.comment}</div>
                          <div className="comment-date">
                            {new Date(comment.created_at).toLocaleString()}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="assignment-detail-sidebar">
                <div className="detail-actions">
                  <h4>Quick Actions</h4>
                  
                  <div className="action-item">
                    <label>Modify Score</label>
                    <input
                      type="number"
                      step="0.01"
                      max={selectedAssignmentDetail.pointsPossible}
                      placeholder={selectedAssignmentDetail.score !== null ? selectedAssignmentDetail.score : 'Enter score'}
                      value={modifications[selectedAssignmentDetail.index] !== undefined ? modifications[selectedAssignmentDetail.index] : ''}
                      onChange={(e) => handleModification(selectedAssignmentDetail.index, e.target.value)}
                      className="detail-score-input"
                      disabled={droppedAssignments[selectedAssignmentDetail.index]}
                    />
                  </div>

                  <div className="action-item">
                    <label className="drop-checkbox-detail">
                      <input
                        type="checkbox"
                        checked={droppedAssignments[selectedAssignmentDetail.index] || false}
                        onChange={() => toggleDropAssignment(selectedAssignmentDetail.index)}
                      />
                      <span>Drop from grade calculation</span>
                    </label>
                  </div>

                  {selectedAssignmentDetail.htmlUrl && (
                    <button 
                      onClick={() => window.open(selectedAssignmentDetail.htmlUrl, '_blank', 'noopener,noreferrer')}
                      className="open-canvas-btn"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                        <polyline points="15 3 21 3 21 9"/>
                        <line x1="10" y1="14" x2="21" y2="3"/>
                      </svg>
                      Open in Canvas
                    </button>
                  )}
                </div>

                {/* Grading Information Section */}
                <div className="grading-info-section">
                  <h4>Grading Information</h4>
                  
                  {selectedAssignmentDetail.gradedAt && (
                    <div className="grading-detail">
                      <div className="grading-icon">✅</div>
                      <div className="grading-content">
                        <label>Graded On</label>
                        <span>{new Date(selectedAssignmentDetail.gradedAt).toLocaleDateString()}</span>
                        <span className="grading-time">
                          {new Date(selectedAssignmentDetail.gradedAt).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                        </span>
                      </div>
                    </div>
                  )}

                  {selectedAssignmentDetail.comments && selectedAssignmentDetail.comments.length > 0 && (
                    <div className="sidebar-comments">
                      <div className="comments-header">
                        <div className="comments-icon">💬</div>
                        <span>Teacher Comments ({selectedAssignmentDetail.comments.length})</span>
                      </div>
                      <div className="sidebar-comments-list">
                        {selectedAssignmentDetail.comments.slice(0, 2).map((comment, idx) => (
                          <div key={idx} className="sidebar-comment-item">
                            <div className="sidebar-comment-author">{comment.author_name}</div>
                            <div className="sidebar-comment-text">
                              {comment.comment.length > 100 
                                ? `${comment.comment.substring(0, 100)}...` 
                                : comment.comment
                              }
                            </div>
                            <div className="sidebar-comment-date">
                              {new Date(comment.created_at).toLocaleDateString()}
                            </div>
                          </div>
                        ))}
                        {selectedAssignmentDetail.comments.length > 2 && (
                          <div className="more-comments">
                            +{selectedAssignmentDetail.comments.length - 2} more comments
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {(!selectedAssignmentDetail.gradedAt && (!selectedAssignmentDetail.comments || selectedAssignmentDetail.comments.length === 0)) && (
                    <div className="no-grading-info">
                      <div className="no-info-icon">📝</div>
                      <span>No grading information available</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {!loading && (
        <>

      {currentGrade !== null && (
        <div className="grade-summary">
          <div className="grade-box">
            <label>Current Grade</label>
            <div className="grade-value">
              <CountUp
                from={0}
                to={currentGrade}
                duration={1}
                className="count-up-text"
              />%
              {currentLetterInfo && (
                <span className="grade-letter-badge">{currentLetterInfo.letter}</span>
              )}
            </div>
            {renderLetterCutoff(currentLetterInfo, currentGrade)}
          </div>
          {projectedGrade !== null && (
            <>
              <div className="grade-box">
                <label>Projected Grade</label>
                <div className="grade-value">
                  <CountUp
                    from={currentGrade}
                    to={projectedGrade}
                    duration={1}
                    className="count-up-text"
                  />%
                  {projectedLetterInfo && (
                    <span className={`grade-letter-badge ${
                      currentLetterInfo && projectedLetterInfo.letter !== currentLetterInfo.letter
                        ? (projectedGrade >= currentGrade ? 'up' : 'down')
                        : ''
                    }`}>
                      {projectedLetterInfo.letter}
                    </span>
                  )}
                </div>
                {renderLetterCutoff(projectedLetterInfo, projectedGrade)}
              </div>
              <div className="grade-box">
                <label>Change</label>
                <div className={`grade-value ${projectedGrade - currentGrade >= 0 ? 'positive' : 'negative'}`}>
                  {projectedGrade - currentGrade >= 0 ? '+' : ''}
                  <CountUp
                    from={0}
                    to={Math.abs(projectedGrade - currentGrade)}
                    duration={1}
                    className="count-up-text"
                  />%
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Assignment Search Section */}
      <div className="assignment-search-section">
        <div className="search-header">
          <h3>Assignment Search</h3>
          <button 
            onClick={() => setShowAssignmentSearch(!showAssignmentSearch)}
            className={`toggle-search-btn ${showAssignmentSearch ? 'active' : ''}`}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8"/>
              <path d="m21 21-4.35-4.35"/>
            </svg>
            {showAssignmentSearch ? 'Hide Search' : 'Search Assignments'}
          </button>
        </div>
        
        {showAssignmentSearch && (
          <div className="search-content">
            <div className="search-input-container">
              <input
                type="text"
                placeholder="Search assignments by name..."
                value={assignmentSearch}
                onChange={(e) => setAssignmentSearch(e.target.value)}
                className="assignment-search-input"
              />
              {assignmentSearch && (
                <button 
                  onClick={() => setAssignmentSearch('')}
                  className="clear-search-btn"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18"/>
                    <line x1="6" y1="6" x2="18" y2="18"/>
                  </svg>
                </button>
              )}
            </div>
            
            {assignmentSearch.trim() && (
              <div className="search-results">
                {(() => {
                  const searchTerm = assignmentSearch.toLowerCase().trim()
                  const matchingAssignments = []
                  
                  // Search through all assignments
                  Object.entries(grouped).forEach(([groupId, groupAssignments]) => {
                    const group = groupMap[groupId]
                    groupAssignments.forEach((submissionData) => {
                      const { assignment, score, index } = submissionData
                      const assignmentName = assignment?.name || 'Unknown'
                      if (assignmentName.toLowerCase().includes(searchTerm)) {
                        matchingAssignments.push({
                          assignment,
                          score,
                          index,
                          groupName: group?.name || 'Unknown Group',
                          pointsPossible: assignment?.points_possible || 0,
                          submissionData // Add the full submission data
                        })
                      }
                    })
                  })
                  
                  if (matchingAssignments.length === 0) {
                    return (
                      <div className="no-search-results">
                        No assignments found matching "{assignmentSearch}"
                      </div>
                    )
                  }
                  
                  return (
                    <div className="search-results-list">
                      <div className="search-results-header">
                        Found {matchingAssignments.length} assignment{matchingAssignments.length !== 1 ? 's' : ''}:
                      </div>
                      {matchingAssignments.map(({ assignment, score, index, groupName, pointsPossible, submissionData }) => {
                        const currentScore = modifications[index] !== undefined ? modifications[index] : score
                        const percentage = pointsPossible > 0 && score !== null ? ((score / pointsPossible) * 100).toFixed(2) : null
                        
                        return (
                          <div 
                            key={index} 
                            className="search-result-item clickable"
                            onClick={(e) => {
                              if (e.target.tagName !== 'INPUT' && e.target.type !== 'checkbox') {
                                openAssignmentDetail(assignment, submissionData, groupName, index)
                              }
                            }}
                          >
                            <div className="search-result-info">
                              <div className="search-result-name">
                                {assignment?.name || 'Unknown'}
                                <span className="search-result-group">({groupName})</span>
                              </div>
                              <div className="search-result-details">
                                {score !== null ? (
                                  <>
                                    {percentage !== null && (
                                      <span className="search-result-percentage">
                                        ({percentage}%)
                                        {modifications[index] !== undefined && pointsPossible > 0 && (
                                          <>
                                            <span className="arrow-small"> → </span>
                                            <span className={`what-if-percentage ${parseFloat(((modifications[index] / pointsPossible) * 100).toFixed(2)) >= parseFloat(percentage) ? 'positive' : 'negative'}`}>
                                              ({((modifications[index] / pointsPossible) * 100).toFixed(2)}%)
                                            </span>
                                          </>
                                        )}
                                      </span>
                                    )}
                                    {' '}{score} / {pointsPossible}
                                  </>
                                ) : (
                                  `Not graded / ${pointsPossible}`
                                )}
                              </div>
                            </div>
                            <div className="search-result-actions">
                              <label className="drop-checkbox" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  checked={droppedAssignments[index] || false}
                                  onChange={() => toggleDropAssignment(index)}
                                  title="Drop this assignment from grade calculation"
                                />
                                <span className="checkbox-label">Drop</span>
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                max={pointsPossible}
                                placeholder={score !== null ? score : 'Enter score'}
                                value={modifications[index] !== undefined ? modifications[index] : ''}
                                onChange={(e) => handleModification(index, e.target.value)}
                                className="search-score-input"
                                disabled={droppedAssignments[index]}
                              />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )
                })()}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="assignments-section">
        <div className="assignments-header">
          <div>
            <h2>What-If Analysis</h2>
          </div>
        </div>
        <p className="hint">Modify assignment scores to see projected grade changes</p>
        <div className="user-tip">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10"/>
            <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/>
            <line x1="12" y1="17" x2="12.01" y2="17"/>
          </svg>
          <span>💡 Tip: Click on any assignment to view detailed information, comments, and timeline</span>
        </div>
        
        {(() => {
          const effectiveGroups = getEffectiveGroups()
          const totalWeight = Math.round(effectiveGroups.reduce((sum, g) => sum + (g.group_weight || 0), 0) * 100) / 100
          const usesWeights = totalWeight > 0
          return (
            <div className="category-weights">
              <div className="category-weights-header">
                <h3>Category Weights</h3>
                <span className={`weights-total ${usesWeights && totalWeight !== 100 ? 'off' : ''}`}>
                  {usesWeights ? `Total: ${totalWeight}%` : 'Not weighted'}
                </span>
              </div>
              <p className="category-weights-note">
                {usesWeights
                  ? 'Change a weight, or add a category that isn\'t in Canvas yet (like a final exam) to see how it affects your grade.'
                  : 'This class counts total points, not weighted categories. Add a category to test extra scores, or give categories weights to try a weighted grade.'}
                {usesWeights && totalWeight < 100 && ' Categories without scores don\'t count yet, so your grade is scaled to the ones that do.'}
              </p>
              <div className="category-weights-list">
                {assignmentGroups.map(g => {
                  const overridden = weightOverrides[g.id] !== undefined
                  return (
                    <div key={g.id} className={`category-weight-row ${overridden ? 'changed' : ''}`}>
                      <span className="category-weight-name">{g.name}</span>
                      {overridden && <span className="category-weight-was">was {g.group_weight || 0}%</span>}
                      <div className="category-weight-input">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={overridden ? weightOverrides[g.id] : (g.group_weight || 0)}
                          onChange={(e) => updateWeightOverride(g, e.target.value)}
                          aria-label={`${g.name} weight`}
                        />
                        <span>%</span>
                      </div>
                    </div>
                  )
                })}
                {customGroups.map(g => {
                  const collapsed = !!collapsedCustomGroups[g.id]
                  const rows = hypotheticalAssignments[g.id] || []
                  const scored = rows.filter(h => h.score !== '' && parseFloat(h.pointsPossible) > 0)
                  const earned = scored.reduce((sum, h) => sum + (parseFloat(h.score) || 0), 0)
                  const possible = scored.reduce((sum, h) => sum + parseFloat(h.pointsPossible), 0)
                  const average = possible > 0 ? ((earned / possible) * 100).toFixed(2) : null
                  return (
                    <div key={g.id} className={`custom-category ${collapsed ? 'collapsed' : ''}`}>
                      <div className="category-weight-row custom">
                        <button
                          onClick={() => toggleCustomGroup(g.id)}
                          className="category-toggle"
                          aria-expanded={!collapsed}
                          title={collapsed ? 'Show assignments' : 'Hide assignments'}
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                            <polyline points="6 9 12 15 18 9"/>
                          </svg>
                        </button>
                        <input
                          type="text"
                          className="category-name-input"
                          placeholder="Category name (e.g. Final Exam)"
                          value={g.name}
                          onChange={(e) => updateCustomGroup(g.id, 'name', e.target.value)}
                        />
                        {average !== null && <span className="custom-category-average">{average}%</span>}
                        <div className="category-weight-input">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="0"
                            value={g.group_weight}
                            onChange={(e) => updateCustomGroup(g.id, 'group_weight', e.target.value)}
                            aria-label="Category weight"
                          />
                          <span>%</span>
                        </div>
                        <button
                          onClick={() => removeCustomGroup(g.id)}
                          className="remove-hypo-btn"
                          title="Remove category"
                        >
                          ✕
                        </button>
                      </div>
                      {!collapsed && (
                        <div className="custom-category-body">
                          {rows.map(hypo => (
                            <div key={hypo.id} className="custom-assignment-row">
                              <input
                                type="text"
                                placeholder="Assignment name (optional)"
                                value={hypo.name}
                                onChange={(e) => updateHypotheticalAssignment(g.id, hypo.id, 'name', e.target.value)}
                                className="hypo-name-input"
                              />
                              <div className="hypo-scores">
                                <input
                                  type="number"
                                  step="0.01"
                                  placeholder="Score"
                                  value={hypo.score}
                                  onChange={(e) => updateHypotheticalAssignment(g.id, hypo.id, 'score', e.target.value)}
                                  className="hypo-score-input"
                                />
                                <span>/</span>
                                <input
                                  type="number"
                                  step="0.01"
                                  placeholder="Total"
                                  value={hypo.pointsPossible}
                                  onChange={(e) => updateHypotheticalAssignment(g.id, hypo.id, 'pointsPossible', e.target.value)}
                                  className="hypo-score-input"
                                />
                              </div>
                              <button
                                onClick={() => removeHypotheticalAssignment(g.id, hypo.id)}
                                className="remove-hypo-btn"
                                title="Remove assignment"
                              >
                                ✕
                              </button>
                            </div>
                          ))}
                          {rows.length === 0 && (
                            <p className="custom-category-empty">No assignments yet. Add one to count this category.</p>
                          )}
                          <button onClick={() => addHypotheticalAssignment(g.id)} className="add-assignment-link">
                            + Add Assignment
                          </button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
              <button onClick={addCustomGroup} className="add-hypo-btn">
                + Add Category
              </button>
            </div>
          )
        })()}

        {Object.entries(grouped).map(([groupId, groupAssignments]) => {
          const group = groupMap[groupId]
          // Custom categories are edited in the Category Weights panel above
          if (!group || group.isCustom) return null
          // Show empty categories that carry weight, so the user can put what-if scores in them
          if (groupAssignments.length === 0 && !(group.group_weight > 0)
            && !(hypotheticalAssignments[groupId]?.length > 0)) return null
          
          // Calculate category average (current and projected)
          const gradedAssignments = groupAssignments.filter(({ score, assignment }) => {
            const pointsPossible = assignment?.points_possible || 0
            // Only include assignments that are graded AND have points possible > 0
            return score !== null && score !== undefined && pointsPossible > 0
          })
          
          let categoryAverage = null
          let projectedCategoryAverage = null
          let hasModifications = false
          
          if (gradedAssignments.length > 0) {
            // Current average
            const totalEarned = gradedAssignments.reduce((sum, { score }) => {
              return sum + (score || 0)
            }, 0)
            const totalPossible = gradedAssignments.reduce((sum, { assignment }) => {
              return sum + (assignment?.points_possible || 0)
            }, 0)
            
            if (totalPossible > 0) {
              categoryAverage = ((totalEarned / totalPossible) * 100).toFixed(2)
            }
          }

          // Projected average: what-if scores (including ones filled in for ungraded
          // assignments), minus dropped assignments, plus hypothetical assignments
          let projectedEarned = 0
          let projectedPossible = 0
          groupAssignments.forEach(({ score, assignment, index }) => {
            const pointsPossible = assignment?.points_possible || 0
            if (pointsPossible <= 0 || droppedAssignments[index]) return
            const effectiveScore = Number.isFinite(modifications[index]) ? modifications[index] : score
            if (effectiveScore === null || effectiveScore === undefined) return
            projectedEarned += effectiveScore
            projectedPossible += pointsPossible
          })

          const groupHypotheticals = hypotheticalAssignments[groupId] || []
          groupHypotheticals.forEach(hypo => {
            if (hypo.score !== '' && hypo.pointsPossible !== '') {
              projectedEarned += parseFloat(hypo.score) || 0
              projectedPossible += parseFloat(hypo.pointsPossible) || 0
            }
          })

          if (projectedPossible > 0) {
            projectedCategoryAverage = ((projectedEarned / projectedPossible) * 100).toFixed(2)
            hasModifications = groupAssignments.some(({ index }) => Number.isFinite(modifications[index]))
              || gradedAssignments.some(({ index }) => droppedAssignments[index])
              || groupHypotheticals.some(hypo => hypo.score !== '' && hypo.pointsPossible !== '')
          }
          
          return (
            <div key={groupId} className="assignment-group">
              <div className="group-header">
                <h3>
                  {group.name}
                  {group.group_weight > 0 && <span className="weight"> ({group.group_weight}%)</span>}
                </h3>
                {categoryAverage !== null && (
                  <div className="category-average">
                    Average: <span className="average-value">{categoryAverage}%</span>
                    {hasModifications && projectedCategoryAverage !== categoryAverage && (
                      <>
                        <span className="arrow">→</span>
                        <span className={`projected-value ${parseFloat(projectedCategoryAverage) >= parseFloat(categoryAverage) ? 'positive' : 'negative'}`}>
                          {projectedCategoryAverage}%
                        </span>
                        <span className={`change-badge ${parseFloat(projectedCategoryAverage) >= parseFloat(categoryAverage) ? 'positive' : 'negative'}`}>
                          {parseFloat(projectedCategoryAverage) >= parseFloat(categoryAverage) ? '+' : ''}
                          {(parseFloat(projectedCategoryAverage) - parseFloat(categoryAverage)).toFixed(2)}%
                        </span>
                      </>
                    )}
                  </div>
                )}
                {categoryAverage === null && hasModifications && projectedCategoryAverage !== null && (
                  <div className="category-average">
                    Average: <span className="average-value">—</span>
                    <span className="arrow">→</span>
                    <span className="projected-value positive">{projectedCategoryAverage}%</span>
                  </div>
                )}
              </div>
              <div className="assignments-list">
                {groupAssignments.map((submissionData) => {
                  const { assignment, score, index } = submissionData
                  const pointsPossible = assignment?.points_possible || 0
                  const currentScore = modifications[index] !== undefined ? modifications[index] : score
                  const percentage = pointsPossible > 0 && score !== null ? ((score / pointsPossible) * 100).toFixed(2) : null
                  
                  const assignmentUrl = assignment?.html_url
                  
                  const handleAssignmentClick = (e) => {
                    if (e.target.tagName !== 'INPUT' && e.target.type !== 'checkbox') {
                      openAssignmentDetail(assignment, submissionData, group.name, index)
                    }
                  }
                  
                  return (
                    <div 
                      key={index} 
                      className={`assignment-item ${assignmentUrl ? 'clickable' : ''} ${droppedAssignments[index] ? 'dropped' : ''}`}
                      onClick={handleAssignmentClick}
                    >
                      <label className="drop-checkbox" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={droppedAssignments[index] || false}
                          onChange={() => toggleDropAssignment(index)}
                          title="Drop this assignment from grade calculation"
                        />
                        <span className="checkbox-label">Drop</span>
                      </label>
                      <div className="assignment-info">
                        <span className="assignment-name">
                          {assignment?.name || 'Unknown'}
                        </span>
                        <span className="assignment-points">
                          {score !== null ? (
                            <>
                              {percentage !== null && (
                                <span className="assignment-percentage">
                                  ({percentage}%)
                                  {modifications[index] !== undefined && pointsPossible > 0 && (
                                    <>
                                      <span className="arrow-small"> → </span>
                                      <span className={`what-if-percentage ${parseFloat(((modifications[index] / pointsPossible) * 100).toFixed(2)) >= parseFloat(percentage) ? 'positive' : 'negative'}`}>
                                        ({((modifications[index] / pointsPossible) * 100).toFixed(2)}%)
                                      </span>
                                    </>
                                  )}
                                </span>
                              )}
                              {' '}{score} / {pointsPossible}
                            </>
                          ) : (
                            `Not graded / ${pointsPossible}`
                          )}
                        </span>
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        max={pointsPossible}
                        placeholder={score !== null ? score : 'Enter score'}
                        value={modifications[index] !== undefined ? modifications[index] : ''}
                        onChange={(e) => handleModification(index, e.target.value)}
                        className="score-input"
                        disabled={droppedAssignments[index]}
                      />
                    </div>
                  )
                })}
                
                {/* Hypothetical Assignments */}
                {hypotheticalAssignments[groupId]?.map((hypo) => (
                  <div key={hypo.id} className="assignment-item hypothetical">
                    <div className="assignment-info">
                      <input
                        type="text"
                        placeholder="Assignment name (optional)"
                        value={hypo.name}
                        onChange={(e) => updateHypotheticalAssignment(groupId, hypo.id, 'name', e.target.value)}
                        className="hypo-name-input"
                      />
                      <div className="hypo-scores">
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Score"
                          value={hypo.score}
                          onChange={(e) => updateHypotheticalAssignment(groupId, hypo.id, 'score', e.target.value)}
                          className="hypo-score-input"
                        />
                        <span>/</span>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Total"
                          value={hypo.pointsPossible}
                          onChange={(e) => updateHypotheticalAssignment(groupId, hypo.id, 'pointsPossible', e.target.value)}
                          className="hypo-score-input"
                        />
                      </div>
                    </div>
                    <button
                      onClick={() => removeHypotheticalAssignment(groupId, hypo.id)}
                      className="remove-hypo-btn"
                      title="Remove"
                    >
                      ✕
                    </button>
                  </div>
                ))}
                
                <button
                  onClick={() => addHypotheticalAssignment(groupId)}
                  className="add-hypo-btn"
                >
                  + Add Hypothetical Assignment
                </button>
              </div>
            </div>
          )
        })}

        <div className="calculate-actions">
          <button 
            onClick={resetAllChanges}
            className="reset-btn"
            disabled={!hasAnyChanges}
          >
            Reset All Changes
          </button>
          <button 
            onClick={calculateProjectedGrade} 
            disabled={loading || !hasAnyChanges}
            className="calculate-btn"
          >
            {loading ? 'Calculating...' : 'Calculate Projected Grade'}
          </button>
        </div>
      </div>

      {error && (
        <div className="error">
          <strong>Error:</strong> {error}
          <button onClick={() => setError('')} className="dismiss-error">Dismiss</button>
        </div>
      )}
      </>
      )}

      {/* Floating Calculate Prompt */}
      {showCalculatePrompt && (
        <div className="calculate-prompt">
          <div className="calculate-prompt-content">
            <div className="calculate-prompt-text">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 11H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-4"/>
                <polyline points="6 9 12 15 18 9"/>
              </svg>
              <span>You have unsaved changes</span>
            </div>
            <div className="calculate-prompt-actions">
              <button 
                onClick={() => setShowCalculatePrompt(false)}
                className="dismiss-prompt-btn"
              >
                Dismiss
              </button>
              <button 
                onClick={calculateProjectedGrade}
                disabled={loading}
                className="calculate-prompt-btn"
              >
                {loading ? 'Calculating...' : 'Calculate Grade'}
              </button>
            </div>
          </div>
        </div>
      )}

      <Analytics />
    </div>
  )
}

export default App
