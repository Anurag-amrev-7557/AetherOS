import { useEffect, useState } from 'react';
import { useDatabase } from '@/core/db';

export type GraphObjectType =
  | 'note'
  | 'bookmark'
  | 'highlight'
  | 'person'
  | 'task'
  | 'shelf_item'
  | 'canvas';

export interface NeighborhoodNode {
  id: string;
  type: GraphObjectType;
  title: string;
  hop: 0 | 1 | 2;
  updatedAt: string;
}

export interface NeighborhoodEdge {
  id: string;
  source: string;
  target: string;
  relationType: string;
}

interface RawEdgeRow {
  id: string;
  source_id: string;
  target_id: string;
  relation_type: string;
}

interface RawObjectRow {
  id: string;
  type: GraphObjectType;
  title: string;
  updated_at: string;
}

const TRAVERSABLE_RELATIONS = [
  'mentions',
  'references',
  'highlight_of',
  'derived_from',
  'scheduled_for',
  'db_relation',
  'has_supertag',
] as const;

const MAX_ONE_HOP = 14;
const MAX_TWO_HOP = 24;

export function useNeighborhoodGraph(params: {
  centerObjectId: string | null;
  maxDepth: 1 | 2;
  refreshTrigger?: number;
}) {
  const { centerObjectId, maxDepth, refreshTrigger = 0 } = params;
  const { db, isReady, userId } = useDatabase();

  const [nodes, setNodes] = useState<NeighborhoodNode[]>([]);
  const [edges, setEdges] = useState<NeighborhoodEdge[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!isReady || !centerObjectId) {
      setNodes([]);
      setEdges([]);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setNodes([]);
    setEdges([]);

    const loadGraph = async () => {
      setIsLoading(true);
      try {
        const relPlaceholders = TRAVERSABLE_RELATIONS.map(() => '?').join(', ');

        // 1. Fetch center object metadata
        const centerObj = await db.getOptional<RawObjectRow>(
          'SELECT id, type, title, updated_at FROM objects WHERE id = ? AND user_id = ? AND deleted_at IS NULL AND archived = 0',
          [centerObjectId, userId],
        );
        if (cancelled) return;
        if (!centerObj) {
          setNodes([]);
          setEdges([]);
          setIsLoading(false);
          return;
        }

        // 2. Fetch all 1-hop edges touching centerObjectId
        const firstHopRawEdges = await db.getAll<RawEdgeRow>(
          `SELECT id, source_id, target_id, relation_type
           FROM edges
          WHERE user_id = ?
            AND (source_id = ? OR target_id = ?)
             AND relation_type IN (${relPlaceholders})`,
          [userId, centerObjectId, centerObjectId, ...TRAVERSABLE_RELATIONS],
        );

        const oneHopCandidateIds = new Set<string>();
        for (const e of firstHopRawEdges) {
          const neighborId: string =
            e.source_id === centerObjectId ? e.target_id : e.source_id;
          if (neighborId && neighborId !== centerObjectId) {
            oneHopCandidateIds.add(neighborId);
          }
        }

        if (oneHopCandidateIds.size === 0) {
          if (!cancelled) {
            setNodes([
              {
                id: centerObj.id,
                type: centerObj.type,
                title: centerObj.title || 'Untitled',
                hop: 0,
                updatedAt: centerObj.updated_at,
              },
            ]);
            setEdges([]);
            setIsLoading(false);
          }
          return;
        }

        // 3. Hydrate and prune 1-hop neighbor objects by recency
        const oneHopIdsList = Array.from(oneHopCandidateIds);
        const oneHopPlaceholders = oneHopIdsList.map(() => '?').join(', ');
        const oneHopObjects = await db.getAll<RawObjectRow>(
          `SELECT id, type, title, updated_at
           FROM objects
          WHERE user_id = ?
            AND id IN (${oneHopPlaceholders})
             AND deleted_at IS NULL
             AND archived = 0
           ORDER BY updated_at DESC
           LIMIT ?`,
          [userId, ...oneHopIdsList, MAX_ONE_HOP],
        );

        const nodeMap = new Map<string, NeighborhoodNode>();
        nodeMap.set(centerObj.id, {
          id: centerObj.id,
          type: centerObj.type,
          title: centerObj.title || 'Untitled',
          hop: 0,
          updatedAt: centerObj.updated_at,
        });

        for (const obj of oneHopObjects) {
          nodeMap.set(obj.id, {
            id: obj.id,
            type: obj.type,
            title: obj.title || 'Untitled',
            hop: 1,
            updatedAt: obj.updated_at,
          });
        }

        const activeOneHopIds = oneHopObjects.map((o) => o.id);
        const allCandidateEdges: RawEdgeRow[] = [...firstHopRawEdges];

        // 4. Optional 2-hop expansion around active 1-hop nodes
        if (maxDepth === 2 && activeOneHopIds.length > 0) {
          const h1Placeholders = activeOneHopIds.map(() => '?').join(', ');
          const secondHopRawEdges = await db.getAll<RawEdgeRow>(
            `SELECT id, source_id, target_id, relation_type
             FROM edges
            WHERE user_id = ?
              AND (source_id IN (${h1Placeholders}) OR target_id IN (${h1Placeholders}))
               AND relation_type IN (${relPlaceholders})`,
            [
              userId,
              ...activeOneHopIds,
              ...activeOneHopIds,
              ...TRAVERSABLE_RELATIONS,
            ],
          );

          allCandidateEdges.push(...secondHopRawEdges);

          const twoHopCandidateIds = new Set<string>();
          for (const e of secondHopRawEdges) {
            if (!nodeMap.has(e.source_id)) twoHopCandidateIds.add(e.source_id);
            if (!nodeMap.has(e.target_id)) twoHopCandidateIds.add(e.target_id);
          }

          if (twoHopCandidateIds.size > 0) {
            const h2List = Array.from(twoHopCandidateIds);
            const h2Placeholders = h2List.map(() => '?').join(', ');
            const twoHopObjects = await db.getAll<RawObjectRow>(
              `SELECT id, type, title, updated_at
               FROM objects
              WHERE user_id = ?
                AND id IN (${h2Placeholders})
                 AND deleted_at IS NULL
                 AND archived = 0
               ORDER BY updated_at DESC
               LIMIT ?`,
              [userId, ...h2List, MAX_TWO_HOP],
            );

            for (const obj of twoHopObjects) {
              nodeMap.set(obj.id, {
                id: obj.id,
                type: obj.type,
                title: obj.title || 'Untitled',
                hop: 2,
                updatedAt: obj.updated_at,
              });
            }
          }
        }

        // 5. Deduplicate edges whose endpoints both survived pruning
        const edgeMap = new Map<string, NeighborhoodEdge>();
        for (const e of allCandidateEdges) {
          if (
            e.source_id !== e.target_id &&
            nodeMap.has(e.source_id) &&
            nodeMap.has(e.target_id)
          ) {
            edgeMap.set(e.id, {
              id: e.id,
              source: e.source_id,
              target: e.target_id,
              relationType: e.relation_type,
            });
          }
        }

        if (!cancelled) {
          setNodes(Array.from(nodeMap.values()));
          setEdges(Array.from(edgeMap.values()));
          setIsLoading(false);
        }
      } catch (error) {
        if (!cancelled) {
          console.error('[Aether Graph] neighborhood load failed', error);
          setNodes([]);
          setEdges([]);
          setIsLoading(false);
        }
      }
    };

    void loadGraph();
    return () => {
      cancelled = true;
    };
  }, [db, isReady, userId, centerObjectId, maxDepth, refreshTrigger]);

  return { nodes, edges, isLoading };
}
