import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useGroupDetailQuery, useGroupMembersQuery } from '../expenses/queries.js';
import { ExpensesTab } from '../expenses/ExpensesTab.jsx';
import { BalancesTab } from '../settlements/BalancesTab.jsx';
import { SettlementsList } from '../settlements/SettlementsList.jsx';
import { MembersTab } from '../members/MembersTab.jsx';
import { InviteSection } from '../members/InviteSection.jsx';
import { DeleteGroupSection } from '../groups/DeleteGroupSection.jsx';

const TABS = [
  { id: 'expenses', label: 'Expenses' },
  { id: 'balances', label: 'Balances' },
  { id: 'members', label: 'Members' },
];

export function GroupPage() {
  const { groupId } = useParams();
  const [activeTab, setActiveTab] = useState('expenses');

  const groupQuery = useGroupDetailQuery(groupId);
  const hasInlineMembers = Array.isArray(groupQuery.data?.members);
  const membersQuery = useGroupMembersQuery(
    groupId,
    Boolean(groupQuery.data?.group) && !hasInlineMembers,
  );

  if (groupQuery.isLoading) {
    return (
      <div role="status" className="text-sm text-slate-600">
        Loading...
      </div>
    );
  }

  if (groupQuery.isError) {
    const status = groupQuery.error?.response?.status;
    const code = groupQuery.error?.response?.data?.error?.code;
    if (status === 404 || code === 'NOT_FOUND') {
      return (
        <div role="alert" className="rounded border bg-white p-6 text-slate-700">
          This trip was not found.
        </div>
      );
    }

    return (
      <div role="alert" className="space-y-3 rounded border border-red-300 bg-red-50 p-4 text-sm text-red-700">
        <p>Could not load this trip. Try again.</p>
        <button
          type="button"
          onClick={() => groupQuery.refetch()}
          className="rounded border border-red-400 bg-white px-3 py-1.5 text-red-700"
        >
          Retry
        </button>
      </div>
    );
  }

  const group = groupQuery.data.group;
  const members = groupQuery.data.members ?? membersQuery.data?.items ?? [];

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">{group.name}</h1>
        <span className="rounded border bg-white px-2.5 py-1 text-xs font-medium text-slate-700">
          {group.baseCurrency}
        </span>
      </div>

      <div role="tablist" aria-label="Trip sections" className="flex gap-2 border-b">
        {TABS.map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.id)}
              className={`border-b-2 px-4 py-2 text-sm font-medium ${
                selected
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel">
        {activeTab === 'expenses' ? (
          <ExpensesTab
            groupId={groupId}
            baseCurrency={group.baseCurrency}
            members={members}
          />
        ) : null}
        {activeTab === 'balances' ? (
          <div className="space-y-8">
            <BalancesTab
              groupId={groupId}
              baseCurrency={group.baseCurrency}
              members={members}
              membershipRole={groupQuery.data.membership?.role}
            />
            <SettlementsList
              groupId={groupId}
              baseCurrency={group.baseCurrency}
              members={members}
            />
          </div>
        ) : null}
        {activeTab === 'members' ? (
          <div className="space-y-6">
            <MembersTab
              groupId={groupId}
              membershipRole={groupQuery.data.membership?.role}
            />
            <InviteSection
              groupId={groupId}
              inviteCode={group.inviteCode}
              isOwner={groupQuery.data.membership?.role === 'owner'}
            />
            <DeleteGroupSection
              groupId={groupId}
              isOwner={groupQuery.data.membership?.role === 'owner'}
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}
