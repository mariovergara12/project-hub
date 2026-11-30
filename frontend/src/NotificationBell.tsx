import { Link } from 'react-router-dom';
import { useNotificationInbox } from './notification-inbox';
import { Icon } from './ui';

export function NotificationBell() {
    const inbox = useNotificationInbox('/me/notifications?limit=1&unread_only=true');
    const count = inbox.data?.unread_count || 0;
    return <Link className="notification-shortcut" to="/notifications" aria-label={`Notifications${count ? `, ${count} unread` : ''}`} title={inbox.error ? 'Notifications — open to retry' : 'Notifications'}><Icon name="bell" />{count > 0 && <span className="notification-count" aria-hidden="true">{count > 99 ? '99+' : count}</span>}{inbox.error && <span className="notification-error-dot" aria-hidden="true" />}</Link>;
}
