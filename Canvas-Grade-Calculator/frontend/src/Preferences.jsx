import React, { useRef, useState } from 'react'
import {
  closestCenter,
  DndContext,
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
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Eye, EyeOff, GripVertical, Upload } from 'lucide-react'
import './Preferences.css'

const covers = [
  { name: 'Valley (default)', url: '' },
  {
    name: 'Solid Dark',
    url:
      'data:image/svg+xml,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2" fill="#10141c"/></svg>',
      ),
  },
  {
    name: 'Mountain Peak',
    url: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=1920&q=80',
  },
  {
    name: 'Ocean Waves',
    url: 'https://images.unsplash.com/photo-1505142468610-359e7d316be0?w=1920&q=80',
  },
  {
    name: 'Turquoise Lake',
    url: 'https://images.unsplash.com/photo-1501785888041-af3ef285b470?w=1920&q=80',
  },
  {
    name: 'Alpine Valley',
    url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=1920&q=80',
  },
  {
    name: 'Yosemite Dawn',
    url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=1920&q=80',
  },
  {
    name: 'Snowy Summits',
    url: 'https://images.unsplash.com/photo-1454496522488-7a8e488e8606?w=1920&q=80',
  },
  {
    name: 'Misty Hills',
    url: 'https://images.unsplash.com/photo-1500534314209-a25ddb2bd429?w=1920&q=80',
  },
  {
    name: 'Poppy Meadow',
    url: 'https://images.unsplash.com/photo-1465146344425-f00d5f5c8f07?w=1920&q=80',
  },
  {
    name: 'Rolling Hills',
    url: 'https://images.unsplash.com/photo-1501854140801-50d01698950b?w=1920&q=80',
  },
  {
    name: 'Lakeside Cabin',
    url: 'https://images.unsplash.com/photo-1470770841072-f978cf4d019e?w=1920&q=80',
  },
  {
    name: 'Above the Clouds',
    url: 'https://images.unsplash.com/photo-1458668383970-8ddd3927deed?w=1920&q=80',
  },
  {
    name: 'Forest Path',
    url: 'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=1920&q=80',
  },
  {
    name: 'Desert Dunes',
    url: 'https://images.unsplash.com/photo-1509316785289-025f5b846b35?w=1920&q=80',
  },
  {
    name: 'Northern Lights',
    url: 'https://images.unsplash.com/photo-1531366936337-7c912a4589a7?w=1920&q=80',
  },
]

function CourseRow({ course, alias, hidden, onRename, onToggle }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: course.id })
  const label = (hidden ? 'Show ' : 'Hide ') + course.name
  return (
    <li
      ref={setNodeRef}
      className="prefs-row"
      style={{ transform: CSS.Translate.toString(transform), transition, zIndex: isDragging ? 1 : 0 }}
    >
      <button
        type="button"
        className="prefs-grip"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Reorder ${course.name}`}
      >
        <GripVertical size={18} />
      </button>
      <label>
        <span title={course.name}>{course.name}</span>
        <input
          aria-label={`Nickname for ${course.name}`}
          value={alias}
          placeholder="Add a nickname"
          onChange={(e) => onRename(e.target.value)}
        />
      </label>
      <button type="button" title={label} aria-label={label} onClick={onToggle}>
        {hidden ? <EyeOff size={18} /> : <Eye size={18} color="#175948" />}
      </button>
    </li>
  )
}

// Keep local uploads small enough to persist with the other preferences.
async function resizeCover(file) {
  const image = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 1920 / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.85)
  } finally {
    image.close()
  }
}

export default function Preferences({ courses, names, hidden, background, onSave, onClose }) {
  const [ordered, setOrdered] = useState(courses)
  const [aliases, setAliases] = useState(names)
  const [visibility, setVisibility] = useState(hidden)
  const [cover, setCover] = useState(background || '')
  const [custom, setCustom] = useState(covers.some((c) => c.url === background) ? null : background)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const upload = useRef(null)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function reorder({ active, over }) {
    if (!over || active.id === over.id) return
    const index = (id) => ordered.findIndex((c) => c.id === id)
    setOrdered(arrayMove(ordered, index(active.id), index(over.id)))
  }

  async function chooseFile(event) {
    const file = event.target.files?.[0]
    if (!file) return
    event.target.value = ''
    setError('')
    setBusy(true)
    try {
      const url = await resizeCover(file)
      setCustom(url)
      setCover(url)
    } catch {
      setError('Could not open this image. Try a JPEG, PNG or WebP file.')
    } finally {
      setBusy(false)
    }
  }

  function save(event) {
    event.preventDefault()
    if (busy) return
    const order = Object.fromEntries(ordered.map(({ id }, index) => [id, index]))
    const trimmed = Object.fromEntries(Object.entries(aliases).map(([id, value]) => [id, value.trim()]))
    onSave({ names: trimmed, hidden: visibility, background: cover, order })
  }

  return (
    <form className="prefs" onSubmit={save}>
      <h3>Cover image</h3>
      <img
        className="prefs-preview"
        alt="Course dashboard cover preview"
        src={cover.replace('w=1920', 'w=800') || '/panorama.webp'}
      />
      <div className="prefs-cover">
        <select
          aria-label="Cover image"
          disabled={busy}
          value={cover}
          onChange={(e) => {
            setError('')
            setCover(e.target.value)
          }}
        >
          {covers.map(({ name, url }) => (
            <option key={name} value={url}>
              {name}
            </option>
          ))}
          {custom && <option value={custom}>Custom image</option>}
        </select>
        <input
          hidden
          type="file"
          ref={upload}
          accept="image/jpeg,image/png,image/webp"
          onChange={chooseFile}
        />
        <button type="button" disabled={busy} onClick={() => upload.current.click()}>
          <Upload size={16} />
          {busy ? 'Loading…' : 'Upload'}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <h3>Courses</h3>
      <p>Drag to reorder or use Space and the arrow keys on a handle. Use the eye to hide a course.</p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={reorder}>
        <SortableContext items={ordered} strategy={verticalListSortingStrategy}>
          <ul>
            {ordered.map((course) => (
              <CourseRow
                key={course.id}
                course={course}
                alias={aliases[course.id] || ''}
                hidden={visibility[course.id]}
                onRename={(value) => setAliases({ ...aliases, [course.id]: value })}
                onToggle={() => setVisibility({ ...visibility, [course.id]: !visibility[course.id] })}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      <div className="prefs-actions">
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="primary" disabled={busy}>
          Save changes
        </button>
      </div>
    </form>
  )
}
