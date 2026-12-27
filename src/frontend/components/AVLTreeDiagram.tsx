import { useMemo } from 'react';
import { SerializedAVLNode, Side } from '../../engine/models/types';

interface PositionedNode {
  node: SerializedAVLNode;
  x: number;
  y: number;
  parentX?: number;
  parentY?: number;
}

interface AVLTreeDiagramProps {
  root: SerializedAVLNode | null;
  side: Side;
  bestPrice: number | null;
  highlightedPrices?: number[];
  selectedPrice?: number | null;
  onSelectNode?: (node: SerializedAVLNode) => void;
}

export function AVLTreeDiagram({
  root,
  side,
  bestPrice,
  highlightedPrices = [],
  selectedPrice,
  onSelectNode,
}: AVLTreeDiagramProps) {
  const { nodes, width, height } = useMemo(() => {
    if (!root) return { nodes: [], width: 500, height: 220 };

    const list: PositionedNode[] = [];
    const xSpacing = 92;
    const ySpacing = 78;
    let cursor = 0;

    const assign = (node: SerializedAVLNode, depth: number): PositionedNode => {
      const leftNode = node.left ? assign(node.left, depth + 1) : null;
      const x = cursor * xSpacing + 64;
      const y = depth * ySpacing + 46;
      cursor += 1;
      const rightNode = node.right ? assign(node.right, depth + 1) : null;

      if (leftNode) {
        leftNode.parentX = x;
        leftNode.parentY = y;
      }
      if (rightNode) {
        rightNode.parentX = x;
        rightNode.parentY = y;
      }

      const positioned: PositionedNode = { node, x, y };
      list.push(positioned);
      return positioned;
    };

    assign(root, 0);
    const maxX = Math.max(...list.map((n) => n.x)) + 64;
    const maxY = Math.max(...list.map((n) => n.y)) + 56;
    return {
      nodes: list,
      width: Math.max(420, maxX),
      height: Math.max(220, maxY),
    };
  }, [root]);

  const sideColor = side === 'BUY' ? '#22c55e' : '#ef4444';
  const sideFill = side === 'BUY' ? 'rgba(34, 197, 94, 0.14)' : 'rgba(239, 68, 68, 0.14)';

  if (!root) {
    return (
      <div className="h-[220px] flex items-center justify-center text-xs text-slate-500 border border-dashed border-[#1e293b] rounded-md">
        No {side} price levels in AVL Tree.
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto bg-[#080c14] border border-[#161f30] rounded-md">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="block mx-auto"
        role="img"
        aria-label={`${side} AVL Tree`}
      >
        {/* Edges */}
        {nodes.map((item) =>
          item.parentX !== undefined && item.parentY !== undefined ? (
            <line
              key={`edge-${item.node.price}`}
              x1={item.parentX}
              y1={item.parentY + 20}
              x2={item.x}
              y2={item.y - 20}
              stroke="#2a3954"
              strokeWidth={1.5}
            />
          ) : null
        )}

        {/* Nodes */}
        {nodes.map((item) => {
          const isBest = bestPrice === item.node.price;
          const isHighlighted = highlightedPrices.includes(item.node.price);
          const isSelected = selectedPrice === item.node.price;

          const stroke = isHighlighted
            ? '#38bdf8'
            : isSelected
              ? '#e2e8f0'
              : isBest
                ? sideColor
                : '#334155';

          const fill = isHighlighted
            ? 'rgba(56, 189, 248, 0.22)'
            : isBest
              ? sideFill
              : '#0e1420';

          return (
            <g
              key={item.node.price}
              transform={`translate(${item.x}, ${item.y})`}
              onClick={() => onSelectNode?.(item.node)}
              className="cursor-pointer"
            >
              <rect
                x={-38}
                y={-22}
                width={76}
                height={44}
                rx={6}
                fill={fill}
                stroke={stroke}
                strokeWidth={isBest || isHighlighted || isSelected ? 2 : 1.2}
              />
              <text
                x={0}
                y={-4}
                textAnchor="middle"
                fill="#f1f5f9"
                fontSize={12}
                fontWeight={600}
                fontFamily="JetBrains Mono, monospace"
              >
                {item.node.price}
              </text>
              <text
                x={0}
                y={12}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize={10}
                fontFamily="JetBrains Mono, monospace"
              >
                {`h${item.node.height} bf${item.node.balanceFactor >= 0 ? '+' : ''}${item.node.balanceFactor}`}
              </text>
              <text
                x={0}
                y={33}
                textAnchor="middle"
                fill={sideColor}
                fontSize={9.5}
                fontFamily="JetBrains Mono, monospace"
              >
                {`Q:${item.node.orderCount} (${item.node.totalQty})`}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
