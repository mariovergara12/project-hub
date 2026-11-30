import { useEffect, useId, useRef, useState } from 'react';
import { api } from './api';
import type { CatalogItem } from './types';
import { Icon } from './ui';

export type SkillChoices = Record<string, 'required' | 'optional'>;

export function SkillPicker({ items, selected, onChange, requirements = false, onCreating }: {
    items: CatalogItem[];
    selected: SkillChoices;
    onChange: (next: SkillChoices) => void;
    requirements?: boolean;
    onCreating: (pending: boolean) => void;
}) {
    const searchId = useId();
    const [query, setQuery] = useState('');
    const [created, setCreated] = useState<CatalogItem[]>([]);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState('');
    const request = useRef<AbortController | null>(null);
    useEffect(() => () => request.current?.abort(), []);
    const catalog = [...new Map([...items, ...created].map(item => [item.id, item])).values()]
        .sort((a, b) => a.name.localeCompare(b.name));
    const name = query.trim().replace(/\s+/g, ' ').toLowerCase();
    const matches = catalog.filter(item => item.name.includes(name));
    const count = Object.keys(selected).length;
    const atLimit = count >= 50;
    const exact = catalog.some(item => item.name === name);

    function toggle(id: string) {
        const next = { ...selected };
        if (next[id]) delete next[id];
        else if (!atLimit) next[id] = 'required';
        onChange(next);
    }
    async function addSkill() {
        if (request.current || !name || name.length > 100 || atLimit || exact) return;
        const controller = new AbortController();
        request.current = controller;
        setPending(true);
        onCreating(true);
        setError('');
        try {
            const skill = await api.post<CatalogItem>('/skills', { name }, controller.signal);
            if (controller.signal.aborted) return;
            setCreated(items => [...items.filter(item => item.id !== skill.id), skill]);
            onChange({ ...selected, [skill.id]: selected[skill.id] || 'required' });
            setQuery('');
        } catch (cause) {
            if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not add skill.');
        } finally {
            request.current = null;
            if (!controller.signal.aborted) { setPending(false); onCreating(false); }
        }
    }
    return <div className="skill-picker">
        <div className="skill-picker-summary"><span>{count} of 50 skills selected</span><span>Changes are saved with {requirements ? 'your project' : 'Save skills'}.</span></div>
        <fieldset className="skill-picker-controls" disabled={pending}>
            <legend className="visually-hidden">Edit skills</legend>
            {count > 0 ? <ul className="selected-skills" aria-label="Selected skills">
                {catalog.filter(item => selected[item.id]).map(item => <li key={item.id}>
                    <span>{item.name}</span>
                    {requirements && <select aria-label={`${item.name} requirement`} value={selected[item.id]} onChange={event => onChange({ ...selected, [item.id]: event.target.value as 'required' | 'optional' })}>
                        <option value="required">Required</option><option value="optional">Optional</option>
                    </select>}
                    <button type="button" className="remove-skill" aria-label={`Remove ${item.name}`} onClick={() => toggle(item.id)}><Icon name="close" /></button>
                </li>)}
            </ul> : <p className="skill-picker-empty">No skills selected. Search below or choose from the list.</p>}
            <label htmlFor={searchId}>Search or add a skill</label>
            <div className="skill-search-row">
                <input id={searchId} type="search" value={query} placeholder="e.g. C++, design, public speaking" maxLength={100} onChange={event => { setQuery(event.target.value); setError(''); }} onKeyDown={event => {
                    if (event.key === 'Enter') { event.preventDefault(); if (!exact) void addSkill(); }
                }} />
                {name && !exact && <button type="button" disabled={atLimit} onClick={() => void addSkill()}>{pending ? 'Adding…' : `Add “${query.trim()}”`}</button>}
            </div>
            <div className="skill-options" role="group" aria-label="Available skills">
                {matches.map(item => <label key={item.id} className="selection-option">
                    <input type="checkbox" checked={!!selected[item.id]} disabled={!selected[item.id] && atLimit} onChange={() => toggle(item.id)} />{item.name}
                </label>)}
            </div>
            {matches.length === 0 && <p className="skill-picker-empty">No matching skills. Add this name to use it.</p>}
        </fieldset>
        {atLimit && <p role="status">Remove a skill before adding another.</p>}
        {error && <p role="alert">{error}</p>}
    </div>;
}
