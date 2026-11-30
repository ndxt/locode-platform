import { useEffect, useRef, useState } from 'react';
import { Button, Empty, Spin, Tag, Tree, type TreeDataNode } from 'antd';
import { MessageCircle } from 'lucide-react';
import { contactRows, directoryRows, directoryText } from '../core/people';
import { imText } from '../i18n';
import { DirectoryLayout } from '../pc/ChatWorkspace';
import type { BackendRequest, Member } from '../types';

interface Unit {
  id: string;
  name: string;
  parent: string;
  order: number;
}

function readUnits(payload: unknown, topUnit: string): Unit[] {
  return directoryRows(payload)
    .flatMap((row) => {
      const id = directoryText(row.unitCode);
      if (!id || directoryText(row.topUnit) !== topUnit) return [];
      return [
        {
          id,
          name: directoryText(row.unitName) || id,
          parent: directoryText(row.parentUnit),
          order: Number(row.unitOrder) || 0,
        },
      ];
    })
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

export function OrganizationDirectory({
  request,
  topUnit,
  currentUserCode,
  unitAsImGroup,
  onPerson,
  onGroup,
}: {
  request?: BackendRequest | undefined;
  topUnit?: string | undefined;
  currentUserCode?: string | undefined;
  unitAsImGroup: boolean;
  onPerson: (member: Member) => void | Promise<void>;
  onGroup: (unitCode: string) => Promise<void>;
}) {
  const [units, setUnits] = useState<Unit[]>([]);
  const [direct, setDirect] = useState(new Set<string>());
  const [people, setPeople] = useState<Record<string, Member[]>>({});
  const [expanded, setExpanded] = useState<React.Key[]>([]);
  const [loading, setLoading] = useState(false);
  const [opening, setOpening] = useState<string>();
  const [error, setError] = useState<string>();
  const [search, setSearch] = useState('');
  const [reload, setReload] = useState(0);
  const generation = useRef(0);
  const openingRef = useRef(false);
  const pendingPeople = useRef(new Set<string>());

  useEffect(() => {
    const version = ++generation.current;
    setUnits([]);
    setPeople({});
    pendingPeople.current = new Set();
    setExpanded([]);
    setDirect(new Set());
    setError(undefined);
    if (!request || !topUnit) return;
    setLoading(true);
    void request('/sys/org/list/unit', { query: { topUnit, pageSize: -1 } })
      .then((payload) => {
        if (generation.current === version) setUnits(readUnits(payload, topUnit));
      })
      .catch(() => {
        if (generation.current === version) setError(imText('organizationLoadFailed'));
      })
      .finally(() => {
        if (generation.current === version) setLoading(false);
      });
    if (unitAsImGroup && currentUserCode) {
      void request(
        '/sys/org/userUnits/' +
          encodeURIComponent(topUnit) +
          '/' +
          encodeURIComponent(currentUserCode),
      )
        .then((payload) => {
          if (generation.current === version) {
            setDirect(new Set(directoryRows(payload).map((row) => directoryText(row.unitCode))));
          }
        })
        .catch(() => {
          if (generation.current === version) setError(imText('unitMembershipLoadFailed'));
        });
    }
    return () => {
      generation.current += 1;
    };
  }, [currentUserCode, reload, request, topUnit, unitAsImGroup]);

  const openGroup = async (id: string) => {
    if (openingRef.current) return;
    openingRef.current = true;
    setOpening(id);
    setError(undefined);
    try {
      await onGroup(id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : imText('openUnitGroupFailed'));
    } finally {
      setOpening(undefined);
      openingRef.current = false;
    }
  };

  const loadPeople = async (unitCode: string) => {
    const pending = pendingPeople.current;
    if (!request || !topUnit || people[unitCode] || pending.has(unitCode)) return;
    const version = generation.current;
    pending.add(unitCode);
    setError(undefined);
    try {
      const payload = await request('/sys/user', { query: { topUnit, unitCode, pageSize: -1 } });
      if (generation.current === version) {
        setPeople((state) => ({ ...state, [unitCode]: contactRows(payload) }));
      }
    } catch {
      if (generation.current === version) setError(imText('organizationMembersLoadFailed'));
    } finally {
      pending.delete(unitCode);
    }
  };

  const nodesByParent = new Map<string, Unit[]>();
  const knownIds = new Set(units.map(({ id }) => id));
  for (const unit of units) {
    const parent = unit.id !== unit.parent && knownIds.has(unit.parent) ? unit.parent : '';
    const siblings = nodesByParent.get(parent) ?? [];
    siblings.push(unit);
    nodesByParent.set(parent, siblings);
  }
  const query = search.trim().toLocaleLowerCase();
  const matches = (text: string) => text.toLocaleLowerCase().includes(query);
  const searchExpanded: React.Key[] = [];
  const tree = (parent: string): TreeDataNode[] =>
    (nodesByParent.get(parent) ?? []).flatMap((unit) => {
      const key = 'unit:' + unit.id;
      const children = tree(unit.id);
      const members = (people[unit.id] ?? []).filter(
        (member) =>
          !query || matches(unit.name) || matches((member.userName || '') + ' ' + member.userCode),
      );
      for (const member of members) {
        const title = member.userName || member.userCode;
        children.push({
          key: key + ':person:' + member.userCode,
          isLeaf: true,
          title:
            member.userCode === currentUserCode ? (
              <span>
                {title} <Tag color="blue">{imText('me')}</Tag>
              </span>
            ) : (
              <Button
                type="text"
                size="small"
                aria-label={imText('workspaceOpenConversation', { value0: title })}
                onClick={(event) => {
                  event.stopPropagation();
                  void onPerson(member);
                }}
              >
                {title}
              </Button>
            ),
        });
      }
      if (query && !matches(unit.name) && !children.length) return [];
      if (query && children.length) searchExpanded.push(key);
      return [
        {
          key,
          children,
          isLeaf: Boolean(people[unit.id]) && children.length === 0,
          title: (
            <span className="im-organization__unit">
              <span>{unit.name}</span>
              {unitAsImGroup && direct.has(unit.id) && (
                <Button
                  type="text"
                  size="small"
                  icon={<MessageCircle size={14} />}
                  aria-label={imText('openUnitGroup', { value0: unit.name })}
                  loading={opening === unit.id}
                  onClick={(event) => {
                    event.stopPropagation();
                    void openGroup(unit.id);
                  }}
                />
              )}
            </span>
          ),
        },
      ];
    });
  const treeData = tree('');

  return (
    <DirectoryLayout
      title={imText('workspaceOrganizations')}
      search={search}
      onSearchChange={setSearch}
      onRefresh={() => setReload((value) => value + 1)}
      refreshing={loading}
      error={error}
    >
      <div className="im-directory__list" aria-busy={loading}>
        {loading ? (
          <div className="im-directory__empty">
            <Spin />
          </div>
        ) : treeData.length ? (
          <Tree
            blockNode
            selectable={false}
            expandAction="click"
            treeData={treeData}
            expandedKeys={[...new Set([...expanded, ...searchExpanded])]}
            onExpand={(keys, { expanded: opened, node }) => {
              setExpanded(keys);
              if (opened) void loadPeople(String(node.key).slice('unit:'.length));
            }}
          />
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            className="im-directory__empty"
            description={imText('noRecords')}
          />
        )}
      </div>
    </DirectoryLayout>
  );
}
