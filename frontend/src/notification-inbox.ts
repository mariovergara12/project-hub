import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { useAuth } from './auth-context';
import type { NotificationPage } from './types';

export function useNotificationInbox(path: string) {
    const { session } = useAuth();
    const userId = session?.user.id;
    const key = `${userId}:${path}`;
    const [attempt, setAttempt] = useState(0);
    const reload = useCallback(() => setAttempt(value => value+1),[]);
    const [result, setResult] = useState<{key:string;data?:NotificationPage;error?:Error}>();
    useEffect(() => {
        if (!userId) return;
        let request: AbortController | undefined;
        function load() {
            request?.abort();
            const controller = new AbortController(); request = controller;
            api.get<NotificationPage>(path,controller.signal).then(data => {
                if (!controller.signal.aborted) setResult({key,data});
            }, cause => { if (!controller.signal.aborted) setResult(previous => ({key,data:previous?.key === key ? previous.data : undefined,error:cause instanceof Error ? cause : new Error('Could not load notifications.')})); });
        }
        function changed(event: Event) { if ((event as CustomEvent<string[]>).detail.includes('/me/notifications')) load(); }
        function visible() { if (document.visibilityState === 'visible') load(); }
        load();
        const timer = window.setInterval(visible,15000);
        window.addEventListener('focus',visible); document.addEventListener('visibilitychange',visible); window.addEventListener('resources-changed',changed);
        return () => { request?.abort(); window.clearInterval(timer); window.removeEventListener('focus',visible); document.removeEventListener('visibilitychange',visible); window.removeEventListener('resources-changed',changed); };
    },[userId,path,key,attempt]);
    return {data:result?.key === key ? result.data : undefined,error:result?.key === key ? result.error : undefined,loading:!!userId && result?.key !== key,reload};
}
