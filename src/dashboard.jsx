import React, { useState } from 'react';
import { ArrowRight, ArrowUpRight, CalendarDays, CircleDollarSign, ClipboardList, FileCheck2, FolderOpen, Search } from 'lucide-react';
import { zeroHash } from 'viem';
import { dateText, dollars } from './arc';

export const views = {
  client: { name: 'Client', title: 'Client dashboard', intro: 'Fund milestones, review deliveries, and keep track of payments.', empty: 'Open a project invite sent to this Arc wallet.' },
  freelancer: { name: 'Freelancer', title: 'Freelancer dashboard', intro: 'Track deadlines, see when work is funded, and follow your payouts.', empty: 'Create a project to start working with a client.' },
};

function nextAction(role, project, item, now) {
  const due = Number(item.due);
  if (role === 'client') {
    if (item.status === 0 && now < due) return { label: 'Fund milestone', date: due };
    if (item.status === 2) return { label: 'Review delivery', date: Number(item.reviewEnds) };
    if ([1, 3].includes(item.status) && now >= due) return { label: 'Claim refund', date: due };
    if (item.status === 1 && project.clientSui === zeroHash) return { label: 'Link Sui wallet', date: due };
    return null;
  }
  if ([1, 3].includes(item.status) && now < due && project.clientSui !== zeroHash) return { label: item.status === 3 ? 'Submit revision' : 'Submit delivery', date: due };
  if (item.status === 2 && now >= Number(item.reviewEnds)) return { label: 'Claim payout', date: Number(item.reviewEnds) };
  return null;
}

export function ProjectDashboard({ projects, role, projectLink, paged, emptyAction }) {
  const [search, setSearch] = useState('');
  const now = Date.now() / 1000;
  const tasks = projects.flatMap(({ id, record: [project, items] }) => items.flatMap((item, index) => {
    const action = nextAction(role, project, item, now);
    return action ? [{ action, project, item, id, index }] : [];
  })).sort((a, b) => a.action.date - b.action.date);
  const milestones = projects.flatMap(({ record: [, items] }) => items);
  const escrowed = milestones.filter((item) => [1, 2, 3].includes(item.status)).reduce((total, item) => total + item.amount, 0n);
  const paid = milestones.filter((item) => item.status === 4).reduce((total, item) => total + item.amount, 0n);
  const summary = [[ClipboardList, 'Actions needed', tasks.length], [FileCheck2, role === 'client' ? 'USDC in escrow' : 'USDC secured', dollars(escrowed)], [CircleDollarSign, role === 'client' ? 'USDC paid' : 'USDC received', dollars(paid)]];
  const needle = search.trim().toLocaleLowerCase();
  const visible = projects.filter(({ record: [project, items] }) => !needle || [project.title, ...items.map(({ title }) => title)].some((name) => name.toLocaleLowerCase().includes(needle)));

  return <div className={`role-dashboard role-dashboard-${role}`}>
    <div className="dashboard-metrics" aria-label={paged ? 'Totals for this page' : 'Dashboard totals'}>{summary.map(([Icon, label, value]) => <div key={label} className="panel dashboard-metric"><span className="step-icon"><Icon size={21} /></span><div><span>{label}</span><strong>{value}</strong></div></div>)}</div>
    {paged && <p className="inline-hint">Totals and actions reflect the projects on this page.</p>}
    <section className="panel dashboard-actions" aria-labelledby="actions-heading">
      <h2 id="actions-heading">{role === 'client' ? 'Funding and reviews' : 'Deliveries and payouts'}</h2>
      {tasks.length === 0 ? <p>No milestones need your action right now.</p> : <ul className="task-list">{tasks.map(({ action, project, item, id, index }) => <li key={`${id}:${index}`}>
        <div><strong>{item.title}</strong><p>{project.title} · {dollars(item.amount)} USDC</p><p>{action.date <= now ? 'Deadline passed' : 'Deadline'} · {dateText(action.date)}</p></div>
        <a className="button button-small" href={projectLink(id, index)}>{action.label} <ArrowRight size={15} /></a>
      </li>)}</ul>}
    </section>
    <section className="dashboard-projects" aria-labelledby="projects-heading">
      <div className="row wrap between dashboard-projects-heading"><h2 id="projects-heading">{views[role].name} projects</h2>{projects.length > 0 && <label className="dashboard-search"><Search size={17} aria-hidden="true" /><input type="search" placeholder="Find project or milestone" aria-label="Find project or milestone" value={search} onChange={(event) => setSearch(event.target.value)} /></label>}</div>
      {!projects.length && <div className="panel empty dashboard-empty"><span className="step-icon"><FolderOpen /></span><h3>{paged ? 'No matching roles on this page' : `No ${role} projects yet`}</h3><p>{paged ? 'Change pages to see older projects.' : views[role].empty}</p>{!paged && emptyAction}</div>}
      {projects.length > 0 && !visible.length && <p role="status">No projects match “{search.trim()}”.</p>}
      {!!visible.length && <div className="project-grid">{visible.map(({ id, record: [project, items] }) => <a className="panel project-card" key={id.toString()} href={projectLink(id)}><div className="row between"><span className="step-icon"><FolderOpen size={20} /></span><ArrowUpRight size={24} /></div><h3>{project.title}</h3><p>{items.length} {items.length === 1 ? 'milestone' : 'milestones'}</p><strong>{dollars(items.filter((item) => item.status === 4).reduce((value, item) => value + item.amount, 0n))} {role === 'client' ? 'paid' : 'received'}</strong></a>)}</div>}
    </section>
  </div>;
}

const icsDate = (seconds) => new Date(Number(seconds) * 1000).toISOString().replace(/[:-]|\.\d{3}/g, '');
const icsText = (value) => value.replace(/\\/g, '\\\\').replace(/\r?\n|\r/g, '\\n').replace(/[;,]/g, '\\$&');

function foldCalendarLine(line) {
  const encoder = new TextEncoder();
  let result = '';
  let length = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (length + size > 75) { result += '\r\n '; length = 1; }
    result += char;
    length += size;
  }
  return result;
}

export function DueDate({ due, title, project, href }) {
  function download() {
    const end = Number(due) + 900;
    if (!Number.isFinite(new Date(end * 1000).getTime())) return;
    const description = icsText(new URL(href, location.href).href);
    const data = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Milestone//Due dates//EN', 'BEGIN:VEVENT', `UID:${description}@milestone`, `DTSTAMP:${icsDate(Date.now() / 1000)}`, `DTSTART:${icsDate(due)}`, `DTEND:${icsDate(end)}`, `SUMMARY:${icsText(`${project} — ${title} due`)}`, `DESCRIPTION:${description}`, 'END:VEVENT', 'END:VCALENDAR', ''].map(foldCalendarLine).join('\r\n');
    const url = URL.createObjectURL(new Blob([data], { type: 'text/calendar;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'milestone-due-date.ics';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <div className="row wrap due-date"><span><CalendarDays size={16} /> Due {dateText(due)}</span><button className="button button-small" onClick={download}>Add to calendar</button></div>;
}
