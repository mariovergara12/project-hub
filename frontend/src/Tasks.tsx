import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from './api';
import { useAuth } from './auth-context';
import { ApiError } from './lib/api-client';
import { ConfirmDialog } from './ConfirmDialog';
import { EmptyState, Icon, PageHeading, PageLoading } from './ui';
import { useMutation } from './use-mutation';
import { refreshResources, useResource } from './use-resource';
import type { MilestoneStatus, ProjectTask, TaskPage, Team } from './types';

const columns: { value: MilestoneStatus; label: string }[] = [
    { value: 'todo', label: 'To do' }, { value: 'in_progress', label: 'In progress' }, { value: 'completed', label: 'Done' },
];

function TaskForm({ projectId, initial, saved, cancel }: { projectId: string; initial?: ProjectTask; saved: () => void; cancel: () => void }) {
    const mutation = useMutation();
    const [memberCursor, setMemberCursor] = useState('');
    const members = useResource<Team>(`/projects/${projectId}/members?limit=100${memberCursor ? `&cursor=${memberCursor}` : ''}`);
    const [assigneeId, setAssigneeId] = useState(initial?.assignee?.id || '');
    const [selectedName, setSelectedName] = useState(initial?.assignee?.display_name || 'Team member');
    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const body = { title: String(form.get('title') || '').trim(), description: String(form.get('description') || '').trim() || null,
            due_date: String(form.get('due_date') || '') || null, assignee_id: assigneeId || null, status: String(form.get('status') || 'todo') };
        void mutation.run(signal => initial ? api.patch(`/tasks/${initial.id}`, body, signal) : api.post(`/projects/${projectId}/tasks`, body, signal), saved);
    }
    const options = members.data?.items || [];
    return <section className="milestone-editor" aria-label={initial ? 'Edit task' : 'New task'}><h2>{initial ? 'Edit task' : 'Create a task'}</h2>
        <form onSubmit={submit} aria-busy={mutation.pending}><fieldset className="profile-fields" disabled={mutation.pending}><legend>Task details</legend>
            <label className="field-wide">Task title<input name="title" required maxLength={200} autoFocus defaultValue={initial?.title || ''} placeholder="What needs to get done?" /></label>
            <label className="field-wide">Description (optional)<textarea name="description" maxLength={10000} rows={3} defaultValue={initial?.description || ''} placeholder="Give your teammate the context they need." /></label>
            <label>Assign to<select value={assigneeId} onChange={event => { setAssigneeId(event.target.value); setSelectedName(event.target.selectedOptions[0].textContent || 'Team member'); }}>
                <option value="">Unassigned</option>{assigneeId && !options.some(item => item.user.id === assigneeId) && <option value={assigneeId}>{selectedName}</option>}
                {options.map(item => <option key={item.user.id} value={item.user.id}>{item.user.display_name || 'Team member'}{item.is_owner ? ' (owner)' : ''}</option>)}
            </select></label>
            <label>Due date (optional)<input name="due_date" type="date" min="0001-01-01" max="9999-12-31" defaultValue={initial?.due_date || ''} /></label>
            <label>Status<select name="status" defaultValue={initial?.status || 'todo'}>{columns.map(column => <option key={column.value} value={column.value}>{column.label}</option>)}</select></label>
            <p className="field-wide form-note">Assigned teammates receive an in-app notification. They can update their task’s progress.</p>
            {members.loading && <p role="status">Loading team members…</p>}
            {members.error && <p role="alert">Could not load team members. <button type="button" onClick={members.reload}>Retry members</button></p>}
            {(memberCursor || members.data?.next_cursor) && <div className="field-wide">{memberCursor && <button type="button" onClick={() => setMemberCursor('')}>First members</button>}{members.data?.next_cursor && <button type="button" onClick={() => setMemberCursor(members.data!.next_cursor!)}>More members</button>}</div>}
            <div className="field-wide milestone-form-actions"><button type="submit" className="button-primary">{mutation.pending ? 'Saving…' : initial ? 'Save task' : 'Create task'}</button><button type="button" onClick={cancel}>Cancel</button></div>
        </fieldset>{mutation.error && <p role="alert">{mutation.error}</p>}</form>
    </section>;
}

function DeleteTask({ task, deleted, cancel }: { task: ProjectTask; deleted: () => void; cancel: () => void }) {
    const mutation = useMutation();
    return <ConfirmDialog title={`Delete “${task.title}”?`} description="This permanently removes the task. Assignment notifications stay in history." confirmLabel="Delete task" pending={mutation.pending} error={mutation.error} cancel={cancel}
        confirm={() => void mutation.run(signal => api.delete(`/tasks/${task.id}`, signal), deleted)} />;
}

export function ProjectTasks() {
    const { projectId = '' } = useParams();
    return <TaskWorkspace key={projectId} projectId={projectId} />;
}

function TaskWorkspace({ projectId }: { projectId: string }) {
    const { session } = useAuth();
    const [params, setParams] = useSearchParams();
    const query = new URLSearchParams({ limit: '50' });
    for (const field of ['cursor', 'assigned_to_me']) if (params.get(field)) query.set(field, params.get(field)!);
    const tasks = useResource<TaskPage>(`/projects/${projectId}/tasks?${query}`);
    const mutation = useMutation();
    const [editor, setEditor] = useState<{ initial?: ProjectTask } | null>(null);
    const [deletion, setDeletion] = useState<ProjectTask | null>(null);
    const [message, setMessage] = useState('');
    const data = tasks.data;
    const owner = data?.project.owner_id === session?.user.id;
    const writable = !!data && !['completed', 'archived'].includes(data.project.status);
    function saved(message: string) { setEditor(null); setDeletion(null); setMessage(message); tasks.reload(); refreshResources(['/me/notifications']); }
    function page(cursor?: string) { const next = new URLSearchParams(params); if (cursor) next.set('cursor', cursor); else next.delete('cursor'); setParams(next); }
    const blocked = mutation.pending || !!editor;
    const today = new Date();
    const todayString = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
    return <main className="app-page task-workspace"><PageHeading eyebrow="A shared plan, clear responsibilities" title="Task manager" description="Know what’s next, who’s doing it, and how your project is moving."
        actions={owner && writable && <button className="button-primary" disabled={blocked} onClick={() => { setEditor({}); setMessage(''); }}><Icon name="plus" />New task</button>} />
        <nav className="subnav" aria-label="Project navigation"><Link to={`/projects/${projectId}`}>Project details</Link><Link to={`/projects/${projectId}/team`}>Team</Link><Link to={`/projects/${projectId}/milestones`}>Milestones</Link><Link to="/my-teams">My teams</Link></nav>
        {message && <p role="status">{message}</p>}{tasks.loading && <PageLoading>Loading tasks…</PageLoading>}
        {tasks.error && <p role="alert">{tasks.error instanceof ApiError && [403,404].includes(tasks.error.status) ? 'Tasks are available only to the owner and current team members.' : tasks.error.message} <button onClick={tasks.reload}>Retry tasks</button></p>}
        {data && <><div className="task-project-heading"><h2>{data.project.title}</h2><span>{data.progress.completed} of {data.progress.total} tasks done</span></div>
            <progress className="task-progress" aria-label="Tasks completed" max={data.progress.total || 1} value={data.progress.completed} />
            {!writable && <p className="milestone-readonly">This project is {data.project.status}. Tasks are read-only.</p>}
            {owner && writable && editor && <TaskForm key={editor.initial?.id || 'new'} projectId={projectId} initial={editor.initial} cancel={() => setEditor(null)} saved={() => saved(editor.initial ? 'Task updated.' : 'Task created. Assigned teammates have been notified.')} />}
            <div className="list-toolbar task-toolbar"><label className="task-mine"><input type="checkbox" checked={params.get('assigned_to_me') === 'true'} disabled={blocked} onChange={event => setParams(event.target.checked ? { assigned_to_me: 'true' } : {})} />Only my tasks</label><p className="form-note">{owner ? 'Assign tasks to your team. Move work forward together.' : 'You can update the status of tasks assigned to you.'}</p></div>
            {!data.items.length ? <EmptyState title={params.has('assigned_to_me') ? 'You’re all caught up' : 'A clear next step starts here'} description={params.has('assigned_to_me') ? 'No tasks are assigned to you on this page.' : owner ? 'Create a task and assign it to a teammate to get started.' : 'Your project owner will add tasks here.'} /> : <div className="task-board">{columns.map(column => <section className={`task-column task-column-${column.value}`} key={column.value} aria-label={column.label}>
                <div className="task-column-heading"><h3><span aria-hidden="true" />{column.label}</h3><span>{data.items.filter(task => task.status === column.value).length}</span></div>
                <ul>{data.items.filter(task => task.status === column.value).map(task => <li className="task-card" key={task.id}><h4>{task.title}</h4>{task.description && <p className="task-description">{task.description}</p>}
                    <div className="task-person"><span className="task-avatar" aria-hidden="true">{(task.assignee?.display_name || '?').split(' ').map(part => part[0]).slice(0,2).join('')}</span><span>{task.assignee?.display_name || 'Unassigned'}{task.assignee?.id === session?.user.id && <small>Assigned to you</small>}</span></div>
                    {task.due_date && <p className={task.status !== 'completed' && task.due_date < todayString ? 'milestone-overdue' : 'milestone-due'}><Icon name="clock" /><time dateTime={task.due_date}>{new Date(`${task.due_date}T12:00:00`).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})}</time></p>}
                    {writable && (owner || task.assignee?.id === session?.user.id) && <label className="task-status-label">Status for {task.title}<select aria-label={`Status for ${task.title}`} value={task.status} disabled={blocked} onChange={event => void mutation.run(signal => api.patch(`/tasks/${task.id}`, {status:event.target.value},signal), () => saved('Task progress updated.'))}>{columns.map(status => <option key={status.value} value={status.value}>{status.label}</option>)}</select></label>}
                    {owner && writable && <div className="task-card-actions"><button disabled={blocked} onClick={() => setEditor({initial:task})} aria-label={`Edit ${task.title}`}>Edit</button><button disabled={blocked} onClick={() => setDeletion(task)} aria-label={`Delete ${task.title}`}>Delete</button></div>}
                </li>)}</ul>{!data.items.some(task => task.status === column.value) && <p className="task-column-empty">Nothing here yet</p>}
            </section>)}</div>}
            <nav className="pagination" aria-label="Task pages">{params.has('cursor') && <button onClick={() => page()}>First page</button>}{data.next_cursor && <button onClick={() => page(data.next_cursor!)}>Next page</button>}</nav>
        </>}
        {mutation.error && <p role="alert">{mutation.error} <button onClick={tasks.reload}>Refresh tasks</button></p>}
        {deletion && <DeleteTask task={deletion} cancel={() => setDeletion(null)} deleted={() => saved('Task deleted.')} />}
    </main>;
}
