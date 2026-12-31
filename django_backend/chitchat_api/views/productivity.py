from django.db import transaction
from ..models import ChitChatUser
import uuid
from django.db.models import Q
from rest_framework.decorators import api_view
from rest_framework.response import Response

from ..models import (
    Note, ProductivityTask, CalendarEvent, Announcement, Workflow, WhiteboardStroke
)
from ..sio import emit_event_sync
from .common import require_auth


@api_view(['GET'])
@require_auth
def get_productivity(request):
    user = request.user_obj
    user_id_str = str(user.id)
    notes = [n.to_dict() for n in Note.objects.filter(Q(author_id=user.id) | Q(shared_with__contains=[user_id_str])).order_by('-updated_at')[:100]]
    tasks = [t.to_dict() for t in ProductivityTask.objects.filter(
        Q(assignee_id=user_id_str) | Q(creator_id=user_id_str)
    ).order_by('-created_at')[:100]]
    events = [e.to_dict() for e in CalendarEvent.objects.filter(
        Q(organizer_id=user_id_str) | Q(attendees__contains=user_id_str)
    ).order_by('-created_at')[:100]]
    announcements = [a.to_dict() for a in Announcement.objects.all().order_by('-created_at')[:100]]
    workflows = [w.to_dict() for w in Workflow.objects.filter(created_by=user_id_str).order_by('-created_at')[:100]]
    strokes = [s.stroke_data for s in reversed(list(WhiteboardStroke.objects.order_by('-created_at', '-id')[:1000]))]
    return Response({
        'notes': notes,
        'tasks': tasks,
        'events': events,
        'announcements': announcements,
        'workflows': workflows,
        'whiteboardStrokes': strokes,
    })


@api_view(['POST'])
@require_auth
@transaction.atomic
def create_note(request):
    user = request.user_obj
    data = request.data
    note_id = (data.get('id') or '').strip()
    editor_name = user.full_name or user.username

    if note_id:
        existing = Note.objects.select_for_update().filter(id=note_id).first()
        if not existing:
            return Response({'error': 'Note no longer exists'}, status=404)
        if existing:
            if str(existing.author_id) != str(user.id) and str(user.id) not in [str(x) for x in (existing.shared_with or [])]:
                return Response({'error': 'Forbidden: You cannot edit this note'}, status=403)
            if data.get('revision') != existing.revision:
                return Response({'error':'Note changed. Reopen it before saving again.'}, status=409)
            if data.get('shareWith'):
                if str(existing.author_id) != str(user.id):
                    return Response({'error':'Only the author can share this note'}, status=403)
                collaborator = ChitChatUser.objects.filter(pk=data['shareWith']).first()
                if not collaborator or collaborator.pk == user.pk:
                    return Response({'error':'Choose another collaborator'}, status=400)
                existing.shared_with = sorted(set(existing.shared_with or []) | {str(collaborator.pk)})
            existing.revision += 1
            existing.workspace = data.get('workspace', existing.workspace)
            existing.title = data.get('title', existing.title) or 'Untitled Note'
            existing.content = data.get('content', existing.content)
            existing.last_edited_by = editor_name
            existing.save(update_fields=['title', 'content', 'last_edited_by', 'updated_at', 'revision', 'workspace', 'shared_with'])
            transaction.on_commit(lambda: emit_event_sync('doc:saved', existing.to_dict(), room=f"note:{existing.id}"))
            for uid in [existing.author_id, *existing.shared_with]:
                transaction.on_commit(lambda uid=uid: emit_event_sync('productivity:updated', {}, room=f"user:{uid}"))
            return Response({'note': existing.to_dict()})

    note = Note.objects.create(
        id=str(uuid.uuid4()),
        title=data.get('title', 'Untitled Note') or 'Untitled Note',
        content=data.get('content', ''),
        author_id=user.id,
        author_name=editor_name,
        workspace=data.get('workspace', 'Shared Workspace'),
        last_edited_by=editor_name
    )
    emit_event_sync('productivity:updated', {}, room=f"user:{user.id}")
    return Response({'note': note.to_dict()})


@api_view(['DELETE'])
@require_auth
def delete_note(request, note_id):
    user = request.user_obj
    note = Note.objects.filter(id=note_id).first()
    if not note:
        return Response({'error': 'Note not found'}, status=404)
    if str(note.author_id) != str(user.id):
        return Response({'error': 'Forbidden: You cannot delete another user\'s note'}, status=403)
    note.delete()
    emit_event_sync('productivity:updated', {})
    return Response({'success': True})


@api_view(['POST'])
@require_auth
def create_task(request):
    user = request.user_obj
    data = request.data
    assignee = ChitChatUser.objects.filter(pk=data.get('assigneeId') or user.pk).first()
    if not assignee:
        return Response({'error':'Assignee is unavailable'}, status=400)
    task = ProductivityTask.objects.create(
        id=str(uuid.uuid4()),
        title=data.get('title', 'New Task'),
        description=data.get('description', ''),
        status=data.get('status', 'todo'),
        priority=data.get('priority', 'medium'),
        due_date=data.get('dueDate', ''),
        assignee_id=str(assignee.pk),
        assignee_name=assignee.full_name or assignee.username,
        creator_id=str(user.id),
        conversation_id=data.get('conversationId', '')
    )
    emit_event_sync('productivity:updated', {}, room=[f'user:{uid}' for uid in {task.creator_id, task.assignee_id}])
    return Response({'task': task.to_dict()})


@api_view(['PUT', 'DELETE'])
@require_auth
def update_task(request, task_id):
    user = request.user_obj
    task = ProductivityTask.objects.filter(id=task_id).first()
    if not task:
        return Response({'error': 'Task not found'}, status=404)

    user_id_str = str(user.id)
    if str(task.assignee_id) != user_id_str and str(getattr(task, 'creator_id', '')) != user_id_str:
        return Response({'error': 'Forbidden: You cannot modify this task'}, status=403)

    if request.method == 'DELETE':
        task.delete()
        emit_event_sync('productivity:updated', {}, room=f"user:{user.id}")
        return Response({'success': True})

    data = request.data
    for field in ['title', 'description', 'status', 'priority', 'due_date']:
        camel = ''.join(w.capitalize() if i > 0 else w for i, w in enumerate(field.split('_')))
        if camel in data: setattr(task, field, data[camel])
        elif field in data: setattr(task, field, data[field])

    task.save()
    emit_event_sync('productivity:updated', {})
    return Response({'task': task.to_dict()})


@api_view(['DELETE'])
@require_auth
def delete_task(request, task_id):
    user = request.user_obj
    task = ProductivityTask.objects.filter(id=task_id).first()
    if not task:
        return Response({'error': 'Task not found'}, status=404)
    if str(task.assignee_id) != str(user.id) and str(getattr(task, 'creator_id', '')) != str(user.id):
        return Response({'error': 'Forbidden: You cannot delete another user\'s task'}, status=403)
    task.delete()
    emit_event_sync('productivity:updated', {})
    return Response({'success': True})


@api_view(['POST'])
@require_auth
def create_event(request):
    user = request.user_obj
    data = request.data
    start_val = (
        data.get('startDate')
        or f"{data.get('date', '')} {data.get('time', '')}".strip()
    )
    event = CalendarEvent.objects.create(
        id=str(uuid.uuid4()),
        title=data.get('title', 'Team Meeting'),
        description=data.get('description', ''),
        start_date=start_val,
        end_date=data.get('endDate', ''),
        location=data.get('location', ''),
        organizer_id=user.id,
        attendees=data.get('attendees', [user.id])
    )
    emit_event_sync('productivity:updated', {}, room=f"user:{user.id}")
    return Response({'event': event.to_dict()})


@api_view(['POST'])
@require_auth
def create_announcement(request):
    user = request.user_obj
    data = request.data
    ann = Announcement.objects.create(
        id=str(uuid.uuid4()),
        title=data.get('title', 'Notice'),
        content=data.get('content', ''),
        author_id=user.id,
        author_name=user.full_name or user.username,
        priority=data.get('priority', 'normal'),
        is_pinned=data.get('isPinned', False)
    )
    emit_event_sync('productivity:updated', {})
    return Response({'announcement': ann.to_dict()})


@api_view(['POST'])
@require_auth
def create_workflow(request):
    user = request.user_obj
    data = request.data
    keyword = str(data.get('triggerKeyword') or '').strip()
    if not keyword or len(keyword) > 255:
        return Response({'error':'Enter a keyword of up to 255 characters'}, status=400)
    wf = Workflow.objects.create(
        trigger_keyword=keyword,
        id=str(uuid.uuid4()),
        name=data.get('name', 'Automation'),
        trigger=data.get('trigger', 'On Message'),
        action=data.get('action', 'Create Task'),
        active=data.get('active', True),
        created_by=user.id
    )
    emit_event_sync('productivity:updated', {})
    return Response({'workflow': wf.to_dict()})
