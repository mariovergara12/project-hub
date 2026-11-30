import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from './api';
import { useMutation } from './use-mutation';
import { refreshResources } from './use-resource';
import { useNotificationInbox } from './notification-inbox';
import { EmptyState, Icon, PageHeading, PageLoading } from './ui';

export function Notifications() {
    const navigate = useNavigate();
    const [params,setParams] = useSearchParams();
    const query = new URLSearchParams({limit:'20'});
    for (const field of ['unread_only','cursor']) if(params.get(field)) query.set(field,params.get(field)!);
    const inbox = useNotificationInbox(`/me/notifications?${query}`);
    const mutation = useMutation();
    function refresh() { refreshResources(['/me/notifications']); }
    function mark(id: string) { void mutation.run(signal => api.patch(`/notifications/${id}/read`,{},signal),refresh); }
    return <main className="app-page notifications-page"><PageHeading eyebrow="Your project updates" title="Notifications" description="Assignments, application decisions, and progress updates, all in one place."
        actions={<button disabled={mutation.pending || !inbox.data?.unread_count} onClick={() => void mutation.run(signal => api.post('/me/notifications/read',{},signal),refresh)}>Mark all as read</button>} />
        <div className="list-toolbar"><label>Show<select value={params.get('unread_only') || ''} onChange={event => setParams(event.target.value ? {unread_only:'true'} : {})}><option value="">All notifications</option><option value="true">Unread only</option></select></label><button onClick={inbox.reload}>Refresh notifications</button></div>
        {inbox.loading && <PageLoading>Loading notifications…</PageLoading>}{inbox.error && <p role="alert">{inbox.error.message} <button onClick={inbox.reload}>Retry notifications</button></p>}
        {inbox.data && <><p className="form-note" aria-live="polite">{inbox.data.unread_count} unread {inbox.data.unread_count === 1 ? 'notification' : 'notifications'}</p>
            {!inbox.data.items.length ? <EmptyState title="You’re all caught up" description="Your project updates will appear here. You’ll be notified when a task is assigned to you or an application is reviewed." /> : <ul className="notification-list">{inbox.data.items.map(item => <li key={item.id} className={item.read_at ? '' : 'notification-unread'}><span className="notification-symbol" aria-hidden="true"><Icon name={item.kind.startsWith('application') ? 'send' : 'check'} /></span><div className="notification-content"><div className="notification-heading"><h2>{item.title}</h2>{!item.read_at && <span className="notification-new">New</span>}</div><p>{item.message}</p><time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</time><div className="notification-actions">{item.link && <Link to={item.link} onClick={event => { if (!item.read_at && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); void mutation.run(signal => api.patch(`/notifications/${item.id}/read`,{},signal), () => { refresh(); navigate(item.link!); }); } }}>{item.kind === 'task_assigned' || item.kind === 'task_status' ? 'Open task manager' : item.kind === 'application_received' ? 'Review application' : 'View application'} <Icon name="arrow" /></Link>}{!item.read_at && <button disabled={mutation.pending} onClick={() => mark(item.id)}>Mark as read</button>}</div></div></li>)}</ul>}
            <nav className="pagination" aria-label="Notification pages">{params.has('cursor') && <button onClick={() => {const next=new URLSearchParams(params);next.delete('cursor');setParams(next);}}>Newest notifications</button>}{inbox.data.next_cursor && <button onClick={() => {const next=new URLSearchParams(params);next.set('cursor',inbox.data!.next_cursor!);setParams(next);}}>Older notifications</button>}</nav>
        </>}{mutation.error && <p role="alert">{mutation.error}</p>}
    </main>;
}
