import { mutate } from '../lib/mutate';
import { showToast } from '../lib/toast';
import React, { useState, useEffect, useRef } from 'react';
import {
  FileText,
  CheckSquare,
  Calendar,
  Megaphone,
  PenTool,
  Zap,
  Plus,
  Trash2,
  Clock,
  Sparkles,
  Eraser,
} from 'lucide-react';
import { Socket } from 'socket.io-client';

interface ProductivityHubProps {
  token: string;
  currentUser: any;
  socket: Socket | null;
  productivity: {
    notes: any[];
    tasks: any[];
    events: any[];
    announcements: any[];
    whiteboardStrokes: any[];
    workflows: any[];
  };
  users: any[];
  onRefresh: () => void;
}

export const ProductivityHub: React.FC<ProductivityHubProps> = ({
  token,
  currentUser,
  socket,
  productivity,
  users,
  onRefresh,
}) => {
  const [subTab, setSubTab] = useState<
    'kanban' | 'docs' | 'whiteboard' | 'calendar' | 'announcements' | 'workflows'
  >('kanban');

  const [taskTitle, setTaskTitle] = useState('');
  const [taskPriority, setTaskPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [taskAssignee, setTaskAssignee] = useState(String(currentUser.id));
  const [taskDueDate, setTaskDueDate] = useState('');

  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [docTitle, setDocTitle] = useState('');
  const [docContent, setDocContent] = useState('');
  const [docWorkspace, setDocWorkspace] = useState('ChitChat Shared Workspace');
  const [remoteEditor, setRemoteEditor] = useState<string | null>(null);
  const [docSyncState, setDocSyncState] = useState<'saved' | 'unsaved' | 'saving' | 'failed'>('saved');

  const noteRevision = useRef(0);
  const draftGeneration = useRef(0);
  const saving = useRef(false);
  const sync = useRef(docSyncState);
  sync.current = docSyncState;
  useEffect(() => {
    if (!activeNoteId || !socket || subTab !== 'docs') return;
    const join = () => socket.emit('doc:join', { noteId: activeNoteId });
    const update = (note: any) => {
      if (note.id !== activeNoteId || sync.current !== 'saved' || note.revision < noteRevision.current) return;
      noteRevision.current = note.revision;
      setDocContent(note.content);
      setDocTitle(note.title);
      setDocWorkspace(note.workspace);
    };
    socket.on('doc:saved', update);
    socket.on('auth:ready', join);
    join();
    return () => {
      socket.off('doc:saved', update);
      socket.off('auth:ready', join);
      socket.emit('room:leave', {room: 'note:' + activeNoteId});
    };
  }, [socket, activeNoteId, subTab]);

  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState(new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10));
  const [eventTime, setEventTime] = useState('15:00');

  const [annTitle, setAnnTitle] = useState('');
  const [annContent, setAnnContent] = useState('');

  const [wfName, setWfName] = useState('');
  const [wfKeyword, setWfKeyword] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [brushColor, setBrushColor] = useState('#8F9EFF');
  const [brushSize, setBrushSize] = useState(3);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!socket) return;

    const handleRemoteDoc = ({ noteId, title, content, editorName }: any) => {
      if (noteId === activeNoteId && sync.current === 'saved') {
        if (title !== undefined) setDocTitle(title);
        if (content !== undefined) setDocContent(content);
        setRemoteEditor(editorName);
      }
    };

    const handleStroke = (stroke: any) => {
      drawStrokeOnCanvas(stroke);
    };

    const handleClear = () => {
      onRefresh();
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    };

    socket.on('doc:remote_edit', handleRemoteDoc);
    socket.on('whiteboard:stroke', handleStroke);
    socket.on('whiteboard:cleared', handleClear);

    return () => {
      socket.off('doc:remote_edit', handleRemoteDoc);
      socket.off('whiteboard:stroke', handleStroke);
      socket.off('whiteboard:cleared', handleClear);
    };
  }, [socket, activeNoteId]);

  useEffect(() => {
    if (subTab === 'whiteboard' && canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      (productivity.whiteboardStrokes || []).forEach((s) => drawStrokeOnCanvas(s));
    }
  }, [subTab, productivity.whiteboardStrokes]);

  const drawStrokeOnCanvas = (stroke: {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    color: string;
    size: number;
  }) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.size;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(stroke.x0, stroke.y0);
    ctx.lineTo(stroke.x1, stroke.y1);
    ctx.stroke();
  };

  const getCanvasPoint = (canvas: HTMLCanvasElement, clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? canvas.width / rect.width : 1;
    const scaleY = rect.height > 0 ? canvas.height / rect.height : 1;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    lastPosRef.current = getCanvasPoint(e.currentTarget, e.clientX, e.clientY);
    setDrawing(true);
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!drawing || !lastPosRef.current) return;
    const { x: x1, y: y1 } = getCanvasPoint(e.currentTarget, e.clientX, e.clientY);
    const stroke = {
      x0: lastPosRef.current.x,
      y0: lastPosRef.current.y,
      x1,
      y1,
      color: brushColor,
      size: brushSize,
    };
    drawStrokeOnCanvas(stroke);
    socket?.emit('whiteboard:draw', stroke);
    lastPosRef.current = { x: x1, y: y1 };
  };

  const handleCanvasTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 0) return;
    const t = e.touches[0];
    lastPosRef.current = getCanvasPoint(e.currentTarget, t.clientX, t.clientY);
    setDrawing(true);
  };

  const handleCanvasTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (!drawing || !lastPosRef.current || e.touches.length === 0) return;
    const t = e.touches[0];
    const { x: x1, y: y1 } = getCanvasPoint(e.currentTarget, t.clientX, t.clientY);
    const stroke = {
      x0: lastPosRef.current.x,
      y0: lastPosRef.current.y,
      x1,
      y1,
      color: brushColor,
      size: brushSize,
    };
    drawStrokeOnCanvas(stroke);
    socket?.emit('whiteboard:draw', stroke);
    lastPosRef.current = { x: x1, y: y1 };
  };

  const handleCanvasMouseUp = () => {
    setDrawing(false);
    lastPosRef.current = null;
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    if (!await mutate('/api/productivity/tasks', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        title: taskTitle.trim(),
        priority: taskPriority,
        assigneeId: taskAssignee,
        dueDate: taskDueDate,
      }),
    })) return;
    setTaskTitle('');
    onRefresh();
  };

  const handleMoveTask = async (taskId: string, status: string) => {
    if (!await mutate(`/api/productivity/tasks/${taskId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status }),
    })) return;
    onRefresh();
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!await mutate(`/api/productivity/tasks/${taskId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    })) return;
    onRefresh();
  };

  const handleSaveDoc = async (shareWith?:string) => {
    if (saving.current) return;
    saving.current = true;
    const generation = ++draftGeneration.current;
    setDocSyncState('saving');
    try {
      const res = await fetch('/api/productivity/notes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          id: activeNoteId,
          revision: noteRevision.current,
          shareWith,
          title: docTitle || 'Untitled Shared Doc',
          content: docContent,
          workspace: docWorkspace,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.note) throw new Error(data.error || 'Unable to save note');
      if (generation !== draftGeneration.current) return;
      noteRevision.current = data.note.revision;
      setActiveNoteId(data.note.id);
      setDocSyncState('saved');
      onRefresh();
    } catch (error) {
      if (generation === draftGeneration.current) {
        setDocSyncState('failed');
        showToast(error instanceof Error ? error.message : 'Unable to save note', 'error');
      }
    } finally {
      saving.current = false;
    }
  };

  useEffect(() => {
    if (!activeNoteId || docSyncState !== 'unsaved') return;
    const timer = window.setTimeout(() => {
      handleSaveDoc();
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [activeNoteId, docTitle, docContent, docSyncState]);

  const handleDocLiveChange = (newTitle: string, newContent: string) => {
    setDocTitle(newTitle);
    setDocContent(newContent);
    setDocSyncState('unsaved');
    if (activeNoteId) {
      socket?.emit('doc:edit', {
        noteId: activeNoteId,
        title: newTitle,
        content: newContent,
        editorName: currentUser.fullName,
      });
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventTitle.trim()) return;
    if (!await mutate('/api/productivity/events', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        title: eventTitle.trim(),
        date: eventDate,
        time: eventTime,
      }),
    })) return;
    setEventTitle('');
    onRefresh();
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annContent.trim()) return;
    if (!await mutate('/api/productivity/announcements', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        title: annTitle.trim(),
        content: annContent.trim(),
      }),
    })) return;
    setAnnTitle('');
    setAnnContent('');
    onRefresh();
  };

  const handleCreateWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wfName.trim() || !wfKeyword.trim()) return;
    if (!await mutate('/api/productivity/workflows', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: wfName.trim(),
        triggerKeyword: wfKeyword.trim(),
      }),
    })) return;
    setWfName('');
    setWfKeyword('');
    onRefresh();
  };

  const columns = [
    { key: 'todo', label: 'To Do / Reminders' },
    { key: 'in_progress', label: 'In Progress' },
    { key: 'review', label: 'In Review' },
    { key: 'done', label: 'Completed' },
  ];

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6 text-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <h2 className="text-xl font-bold text-white">
            Team Collaboration &amp; Workspaces
          </h2>
          <p className="text-xs text-[#B6B8C3]">
            Task boards, live shared documents, interactive whiteboards, group calendars, announcements &amp; chat automations.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'kanban', label: 'Tasks & Boards', icon: CheckSquare },
            { id: 'docs', label: 'Shared Notes', icon: FileText },
            { id: 'whiteboard', label: 'Whiteboard', icon: PenTool },
            { id: 'calendar', label: 'Calendar', icon: Calendar },
            { id: 'announcements', label: 'Announcements', icon: Megaphone },
            { id: 'workflows', label: 'Automations', icon: Zap },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setSubTab(t.id as any)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold transition-all ${subTab === t.id
                  ? 'bg-brand-blue text-brand-dark shadow-lg'
                  : 'bg-white/5 text-[#B6B8C3] hover:bg-white/10 hover:text-white'
                  }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 1. KANBAN & TASK MANAGEMENT */}
      {subTab === 'kanban' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateTask}
            className="bg-[#151136]/85 backdrop-blur-xl border border-white/10 rounded-3xl p-4 flex flex-wrap items-center gap-3 shadow-xl"
          >
            <input
              type="text"
              placeholder="Add new task or personal reminder (or type #task in any chat)..."
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              className="flex-1 min-w-[220px] bg-[#0E0B26] border border-white/15 rounded-2xl px-4 py-2.5 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
            />
            <select
              value={taskPriority}
              onChange={(e) => setTaskPriority(e.target.value as any)}
              className="bg-[#0E0B26] border border-white/15 rounded-2xl px-3.5 py-2.5 text-xs font-medium text-white"
            >
              <option value="low">Low Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="high">High Priority</option>
            </select>
            <select
              value={taskAssignee}
              onChange={(e) => setTaskAssignee(e.target.value)}
              className="bg-[#0E0B26] border border-white/15 rounded-2xl px-3.5 py-2.5 text-xs font-medium text-white"
            >
              <option value={currentUser.id}>Assign to me</option>
              {users.filter(u => u.id !== currentUser.id).map((u) => (
                <option key={u.id} value={u.id}>
                  Assignee: {u.fullName}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={taskDueDate}
              onChange={(e) => setTaskDueDate(e.target.value)}
              className="bg-[#0E0B26] border border-white/15 rounded-2xl px-3.5 py-2.5 text-xs text-white"
            />
            <button
              type="submit"
              className="px-5 py-2.5 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold hover:opacity-90 flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Create Task
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {columns.map((col) => {
              const colTasks = (productivity.tasks || []).filter((t) => t.status === col.key);
              return (
                <div
                  key={col.key}
                  className="bg-[#151136]/75 backdrop-blur-xl border border-white/10 rounded-3xl p-4 flex flex-col min-h-[380px]"
                >
                  <div className="flex items-center justify-between mb-3 px-1">
                    <span className="text-xs font-bold uppercase tracking-wider text-brand-blue">
                      {col.label}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-white text-xs font-semibold">
                      {colTasks.length}
                    </span>
                  </div>

                  <div className="space-y-2.5 flex-1">
                    {colTasks.map((task) => (
                      <div
                        key={task.id}
                        className="bg-[#1E1846] border border-white/10 rounded-2xl p-3.5 shadow-lg space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-semibold text-white leading-snug">
                            {task.title}
                          </span>
                          <button
                            onClick={() => handleDeleteTask(task.id)}
                            className="text-[#B6B8C3] hover:text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        {task.description && (
                          <p className="text-xs text-[#B6B8C3]">{task.description}</p>
                        )}
                        <div className="flex items-center justify-between text-[11px] text-[#B6B8C3] pt-1">
                          <span
                            className={`px-2 py-0.5 rounded-full font-semibold uppercase ${task.priority === 'high'
                              ? 'bg-pink-500/20 text-pink-300'
                              : task.priority === 'medium'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-brand-blue/20 text-brand-blue'
                              }`}
                          >
                            {task.priority}
                          </span>
                          <span>{task.assigneeName}</span>
                        </div>

                        <div className="flex flex-wrap gap-1 pt-1.5 border-t border-white/10">
                          {columns
                            .filter((c) => c.key !== task.status)
                            .map((c) => (
                              <button
                                key={c.key}
                                onClick={() => handleMoveTask(task.id, c.key)}
                                className="text-[10px] px-2 py-0.5 rounded-lg bg-white/5 hover:bg-white/15 text-white font-medium"
                              >
                                → {c.label}
                              </button>
                            ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. SHARED NOTES */}
      {subTab === 'docs' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 bg-[#151136]/85 border border-white/10 rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Shared Notes</h3>
              <button
                onClick={() => {
                  if (saving.current || (docSyncState !== 'saved' && !confirm('Discard unsaved edits?'))) return;
                  ++draftGeneration.current;
                  noteRevision.current = 0;
                  setDocWorkspace('Shared Workspace');
                  setActiveNoteId(null);
                  setDocTitle('');
                  setDocContent('');
                  setDocSyncState('saved');
                }}
                className="text-xs text-brand-blue font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> New Note
              </button>
            </div>

            <div className="space-y-2 max-h-[420px] overflow-y-auto">
              {(productivity.notes || []).map((n) => (
                <div
                  key={n.id}
                  onClick={() => {
                    if (saving.current || (docSyncState !== 'saved' && !confirm('Discard unsaved edits?'))) return;
                    ++draftGeneration.current;
                    noteRevision.current = n.revision;
                    setActiveNoteId(n.id);
                    setDocTitle(n.title);
                    setDocContent(n.content);
                    setDocWorkspace(n.workspace || 'Shared Workspace');
                    setDocSyncState('saved');
                  }}
                  className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${activeNoteId === n.id
                    ? 'bg-brand-blue/15 border-brand-blue/50'
                    : 'bg-white/5 border-white/10 hover:bg-white/10'
                    }`}
                >
                  <div className="text-sm font-semibold text-white">{n.title}</div>
                  <div className="text-[11px] text-[#B6B8C3] mt-0.5">
                    {n.workspace} • Edited by {n.lastEditedBy}
                  </div>
                </div>
              ))}
              {(!productivity.notes || productivity.notes.length === 0) && (
                <p className="text-xs text-[#B6B8C3] py-8 text-center">
                  No documents yet. Type on the right and click Save.
                </p>
              )}
            </div>
          </div>

          <div className="lg:col-span-8 bg-[#151136]/85 border border-white/10 rounded-3xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                type="text"
                placeholder="Note Title..."
                readOnly={docSyncState === 'saving'}
                value={docTitle}
                onChange={(e) => handleDocLiveChange(e.target.value, docContent)}
                className="text-lg font-bold text-white bg-transparent border-b border-transparent focus:border-brand-blue focus:outline-none flex-1"
              />
              <div className="flex items-center gap-2">
                {remoteEditor && (
                  <span className="text-xs text-emerald-300 bg-emerald-500/15 px-3 py-1 rounded-full">
                    Live with {remoteEditor}
                  </span>
                )}
                <span className="text-[11px] text-[#8E92B2]">
                  {docSyncState === 'saving'
                    ? 'Saving...'
                    : docSyncState === 'failed' ? 'Save failed' : docSyncState === 'unsaved'
                      ? 'Unsaved changes'
                      : activeNoteId
                        ? 'Saved'
                        : 'Draft'}
                </span>
                {activeNoteId && productivity.notes.some(n => n.id === activeNoteId && n.authorId === currentUser.id) && (
                  <button disabled={docSyncState === 'saving'} onClick={async () => {
                    if (!confirm('Delete this note?')) return;
                    const id = activeNoteId;
                    const generation = ++draftGeneration.current;
                    if (!await mutate('/api/productivity/notes/' + id, {method:'DELETE', headers:{Authorization:'Bearer ' + token}})) return;
                    if (generation === draftGeneration.current) {
                      setActiveNoteId(null); setDocContent(''); setDocTitle(''); setDocSyncState('saved');
                      noteRevision.current = 0;
                    }
                    onRefresh();
                  }}>Delete note</button>
                )}
                <button
                  onClick={() => handleSaveDoc()}
                  disabled={docSyncState === 'saving'}
                  className="px-5 py-2 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  {docSyncState === 'saving' ? 'Saving...' : 'Save Note'}
                </button>
              </div>
            </div>

            <input
              type="text"
              placeholder="Workspace Name"
              readOnly={docSyncState === 'saving'}
              value={docWorkspace}
              onChange={e => { setDocWorkspace(e.target.value); setDocSyncState('unsaved'); }}
              className="w-full text-xs text-white bg-[#0E0B26] border border-white/15 rounded-xl px-3.5 py-2"
            />

            {activeNoteId && productivity.notes.some(n => n.id === activeNoteId && n.authorId === currentUser.id) && (
              <select aria-label="Share editing access" value="" disabled={docSyncState !== 'saved'}
                className="rounded-xl bg-[#0E0B26] px-3 py-2 text-white"
                onChange={e => {
                  const id = e.target.value;
                  if (id && confirm('Give this person permission to read and edit this note?')) void handleSaveDoc(id);
                }}>
                <option value="">Share editing access…</option>
                {users.filter(u => u.id !== currentUser.id).map(u => <option key={u.id} value={u.id}>@{u.username}</option>)}
              </select>
            )}
            <textarea
              rows={14}
              placeholder="Write shared team notes, ideas, or meeting minutes here..."
              readOnly={docSyncState === 'saving'}
              value={docContent}
              onChange={(e) => handleDocLiveChange(docTitle, e.target.value)}
              className="w-full bg-[#0E0B26] border border-white/15 rounded-2xl p-4 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue leading-relaxed"
            />
          </div>
        </div>
      )}

      {/* 3. SHARED WHITEBOARD */}
      {subTab === 'whiteboard' && (
        <div className="bg-[#151136]/85 border border-white/10 rounded-3xl p-5 space-y-4 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-sm font-bold text-white">
                Shared Interactive Whiteboard
              </span>
              <input
                type="color"
                value={brushColor}
                onChange={(e) => setBrushColor(e.target.value)}
                className="w-8 h-8 rounded cursor-pointer border border-white/20 bg-transparent"
              />
              <input
                type="range"
                min={1}
                max={12}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="w-24"
              />
            </div>

            <button
              onClick={() => {
                socket?.emit('whiteboard:clear');
              }}
              className="px-4 py-1.5 rounded-full bg-red-500/20 text-red-300 hover:bg-red-500/30 text-xs font-semibold flex items-center gap-1.5"
            >
              <Eraser className="w-3.5 h-3.5" />
              Clear my strokes
            </button>
          </div>

          <div className="border border-white/15 rounded-2xl overflow-hidden bg-[#0B0820]">
            <canvas
              ref={canvasRef}
              width={960}
              height={460}
              onMouseDown={handleCanvasMouseDown}
              onMouseMove={handleCanvasMouseMove}
              onMouseUp={handleCanvasMouseUp}
              onMouseLeave={handleCanvasMouseUp}
              onTouchStart={handleCanvasTouchStart}
              onTouchMove={handleCanvasTouchMove}
              onTouchEnd={handleCanvasMouseUp}
              className="w-full h-[420px] cursor-crosshair block touch-none"
            />
          </div>
        </div>
      )}

      {/* 4. GROUP CALENDAR */}
      {subTab === 'calendar' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateEvent}
            className="lg:col-span-5 bg-[#151136]/85 border border-white/10 rounded-3xl p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-white">Schedule Group Event</h3>
            <div>
              <label className="block text-xs text-[#B6B8C3] mb-1">Event Title</label>
              <input
                type="text"
                required
                placeholder="e.g. Weekly Catch-Up"
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                className="w-full bg-[#0E0B26] border border-white/15 rounded-2xl px-4 py-2.5 text-sm text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#B6B8C3] mb-1">Date</label>
                <input
                  type="date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="w-full bg-[#0E0B26] border border-white/15 rounded-2xl px-3.5 py-2.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-[#B6B8C3] mb-1">Time</label>
                <input
                  type="time"
                  value={eventTime}
                  onChange={(e) => setEventTime(e.target.value)}
                  className="w-full bg-[#0E0B26] border border-white/15 rounded-2xl px-3.5 py-2.5 text-xs text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full py-3 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold"
            >
              Add to Calendar
            </button>
          </form>

          <div className="lg:col-span-7 bg-[#151136]/85 border border-white/10 rounded-3xl p-6 space-y-3">
            <h3 className="text-base font-bold text-white">Upcoming Events</h3>
            {(productivity.events || []).length === 0 ? (
              <p className="text-xs text-[#B6B8C3] py-8 text-center">No scheduled events yet.</p>
            ) : (
              <div className="space-y-2.5">
                {(productivity.events || []).map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between p-4 rounded-2xl bg-white/5 border border-white/10"
                  >
                    <div>
                      <div className="text-sm font-semibold text-white">{ev.title}</div>
                      <div className="text-xs text-[#B6B8C3] flex items-center gap-2 mt-0.5">
                        <Clock className="w-3.5 h-3.5 text-brand-blue" />
                        <span>
                          {ev.startDate} • By {ev.organizerId === currentUser.id ? currentUser.fullName : users.find(u => u.id === ev.organizerId)?.fullName || 'Organizer'}
                        </span>
                      </div>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-brand-blue/20 text-brand-blue text-xs font-semibold">
                      Scheduled
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. ANNOUNCEMENTS */}
      {subTab === 'announcements' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateAnnouncement}
            className="lg:col-span-5 bg-[#151136]/85 border border-white/10 rounded-3xl p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-white">Publish Announcement</h3>
            <input
              type="text"
              required
              placeholder="Headline..."
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              className="w-full bg-[#0E0B26] border border-white/15 rounded-2xl px-4 py-2.5 text-sm text-white"
            />
            <textarea
              rows={4}
              required
              placeholder="Announcement details..."
              value={annContent}
              onChange={(e) => setAnnContent(e.target.value)}
              className="w-full bg-[#0E0B26] border border-white/15 rounded-2xl p-3.5 text-sm text-white"
            />
            <button
              type="submit"
              className="w-full py-3 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold"
            >
              Broadcast Announcement
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {(productivity.announcements || []).map((a) => (
              <div
                key={a.id}
                className="bg-[#151136]/85 border border-white/10 rounded-3xl p-5 shadow-xl space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-white">{a.title}</span>
                  <span className="text-[11px] text-[#B6B8C3]">
                    {new Date(a.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="text-xs text-white/85 leading-relaxed">{a.content}</p>
                <div className="text-[11px] text-brand-blue font-medium">
                  Posted by {a.authorName}
                </div>
              </div>
            ))}
            {(!productivity.announcements || productivity.announcements.length === 0) && (
              <div className="bg-[#151136]/85 border border-white/10 rounded-3xl p-8 text-center text-xs text-[#B6B8C3]">
                No announcements broadcasted yet.
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6. AUTOMATIONS */}
      {subTab === 'workflows' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateWorkflow}
            className="lg:col-span-5 bg-[#151136]/85 border border-white/10 rounded-3xl p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-brand-blue" />
              Create Chat Automation Rule
            </h3>
            <p className="text-xs text-[#B6B8C3]">
              Create a task when a message in an active chat contains your keyword.
            </p>
            <input
              type="text"
              required
              placeholder="Rule Name"
              value={wfName}
              onChange={(e) => setWfName(e.target.value)}
              className="w-full bg-[#0E0B26] border border-white/15 rounded-2xl px-4 py-2.5 text-sm text-white"
            />
            <input
              type="text"
              required
              placeholder="Trigger Keyword (e.g. #todo or urgent:)"
              value={wfKeyword}
              onChange={(e) => setWfKeyword(e.target.value)}
              className="w-full bg-[#0E0B26] border border-white/15 rounded-2xl px-4 py-2.5 text-sm text-white"
            />
            <button
              type="submit"
              className="w-full py-3 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold hover:opacity-90"
            >
              Activate Rule
            </button>
          </form>

          <div className="lg:col-span-7 bg-[#151136]/85 border border-white/10 rounded-3xl p-6 space-y-3">
            <h3 className="text-base font-bold text-white">Active Automation Rules</h3>
            <div className="p-4 rounded-2xl bg-brand-blue/15 border border-brand-blue/30 text-xs text-white">
              <strong>Default Rule:</strong> Your outgoing message containing <code>#task</code> or <code>todo:</code> automatically creates a high-priority task.
            </div>
            {(productivity.workflows || []).map((wf) => (
              <div
                key={wf.id}
                className="flex items-center justify-between p-4 rounded-2xl bg-white/5 border border-white/10"
              >
                <div>
                  <div className="text-sm font-semibold text-white">{wf.name}</div>
                  <div className="text-xs text-[#B6B8C3]">
                    When message contains <code>&ldquo;{wf.triggerKeyword}&rdquo;</code> → Create Task
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-semibold">
                  {wf.active ? 'Active' : 'Recreate with a keyword'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
