import { FIFOQueue } from '../FIFOQueue/FIFOQueue';
import { PriceLevelSummary, SerializedAVLNode } from '../../models/types';

export interface AVLRotationEvent {
  type: 'ROTATE_LL' | 'ROTATE_RR' | 'ROTATE_LR' | 'ROTATE_RL';
  pivotPrice: number;
  affectedPrices: number[];
  detail: string;
}

export interface AVLStats {
  operationsPerformed: number;
  comparisons: number;
  rotations: number;
}

export class AVLNode {
  public key: number; // Integer price tick
  public queue: FIFOQueue;
  public height = 1;
  public left: AVLNode | null = null;
  public right: AVLNode | null = null;

  constructor(key: number, queue: FIFOQueue) {
    this.key = key;
    this.queue = queue;
  }
}

/**
 * Genuine self-balancing AVL Tree keyed by integer price ticks.
 * Each node stores a doubly-linked FIFOQueue of orders at that price level.
 * Supports O(log P) insert, delete, search, getMin, and getMax with LL/RR/LR/RL rotations.
 */
export class AVLTree {
  private root: AVLNode | null = null;
  private _size = 0;

  // Cached extreme pointers for O(1) best bid / best ask reads while keeping O(log P) maintenance
  private cachedMin: AVLNode | null = null;
  private cachedMax: AVLNode | null = null;

  public get size(): number {
    return this._size;
  }

  public isEmpty(): boolean {
    return this.root === null;
  }

  public clear(): void {
    this.root = null;
    this._size = 0;
    this.cachedMin = null;
    this.cachedMax = null;
  }

  private getHeight(node: AVLNode | null): number {
    return node ? node.height : 0;
  }

  private updateHeight(node: AVLNode): void {
    const lh = this.getHeight(node.left);
    const rh = this.getHeight(node.right);
    node.height = (lh > rh ? lh : rh) + 1;
  }

  public getBalanceFactor(node: AVLNode | null): number {
    if (!node) return 0;
    return this.getHeight(node.left) - this.getHeight(node.right);
  }

  private rotateRight(
    y: AVLNode,
    stats?: AVLStats
  ): AVLNode {
    const x = y.left!;
    const t2 = x.right;

    x.right = y;
    y.left = t2;

    this.updateHeight(y);
    this.updateHeight(x);

    if (stats) {
      stats.rotations += 1;
      stats.operationsPerformed += 1;
    }

    return x;
  }

  private rotateLeft(
    x: AVLNode,
    stats?: AVLStats
  ): AVLNode {
    const y = x.right!;
    const t2 = y.left;

    y.left = x;
    x.right = t2;

    this.updateHeight(x);
    this.updateHeight(y);

    if (stats) {
      stats.rotations += 1;
      stats.operationsPerformed += 1;
    }

    return y;
  }

  private refreshExtremes(): void {
    let minNode = this.root;
    while (minNode && minNode.left) {
      minNode = minNode.left;
    }
    this.cachedMin = minNode;

    let maxNode = this.root;
    while (maxNode && maxNode.right) {
      maxNode = maxNode.right;
    }
    this.cachedMax = maxNode;
  }

  public search(price: number, stats?: AVLStats): FIFOQueue | null {
    let curr = this.root;
    while (curr) {
      if (stats) {
        stats.operationsPerformed += 1;
        stats.comparisons += 1;
      }
      if (price === curr.key) {
        return curr.queue;
      }
      curr = price < curr.key ? curr.left : curr.right;
    }
    return null;
  }

  public getMinNode(stats?: AVLStats): AVLNode | null {
    if (!this.cachedMin) return null;
    if (stats) {
      stats.operationsPerformed += 1;
    }
    return this.cachedMin;
  }

  public getMaxNode(stats?: AVLStats): AVLNode | null {
    if (!this.cachedMax) return null;
    if (stats) {
      stats.operationsPerformed += 1;
    }
    return this.cachedMax;
  }

  /**
   * Non-cached O(log P) tree walk used in tests and verification.
   */
  public findMinByTraversal(): AVLNode | null {
    let curr = this.root;
    while (curr && curr.left) {
      curr = curr.left;
    }
    return curr;
  }

  public findMaxByTraversal(): AVLNode | null {
    let curr = this.root;
    while (curr && curr.right) {
      curr = curr.right;
    }
    return curr;
  }

  /**
   * Inserts a price level if absent, or returns the existing FIFOQueue at that price.
   */
  public getOrInsert(
    price: number,
    stats?: AVLStats,
    onRotate?: (ev: AVLRotationEvent) => void
  ): { queue: FIFOQueue; created: boolean } {
    let created = false;
    let targetQueue: FIFOQueue | null = null;

    const insertRec = (node: AVLNode | null): AVLNode => {
      if (!node) {
        const q = new FIFOQueue();
        targetQueue = q;
        created = true;
        this._size += 1;
        if (stats) stats.operationsPerformed += 1;
        return new AVLNode(price, q);
      }

      if (stats) {
        stats.operationsPerformed += 1;
        stats.comparisons += 1;
      }

      if (price < node.key) {
        node.left = insertRec(node.left);
      } else if (price > node.key) {
        node.right = insertRec(node.right);
      } else {
        targetQueue = node.queue;
        return node;
      }

      this.updateHeight(node);
      const balance = this.getBalanceFactor(node);

      // Left Left Case
      if (balance > 1 && node.left && price < node.left.key) {
        const childKey = node.left.key;
        const rotated = this.rotateRight(node, stats);
        onRotate?.({
          type: 'ROTATE_LL',
          pivotPrice: node.key,
          affectedPrices: [node.key, childKey],
          detail: `Left-Left imbalance (bf=${balance}) at ${node.key}: right rotation lifts ${childKey}`,
        });
        return rotated;
      }

      // Right Right Case
      if (balance < -1 && node.right && price > node.right.key) {
        const childKey = node.right.key;
        const rotated = this.rotateLeft(node, stats);
        onRotate?.({
          type: 'ROTATE_RR',
          pivotPrice: node.key,
          affectedPrices: [node.key, childKey],
          detail: `Right-Right imbalance (bf=${balance}) at ${node.key}: left rotation lifts ${childKey}`,
        });
        return rotated;
      }

      // Left Right Case
      if (balance > 1 && node.left && price > node.left.key) {
        const leftKey = node.left.key;
        const grandKey = node.left.right ? node.left.right.key : price;
        node.left = this.rotateLeft(node.left, stats);
        const rotated = this.rotateRight(node, stats);
        onRotate?.({
          type: 'ROTATE_LR',
          pivotPrice: node.key,
          affectedPrices: [node.key, leftKey, grandKey],
          detail: `Left-Right imbalance (bf=${balance}) at ${node.key}: left-rotate ${leftKey} then right-rotate ${node.key}`,
        });
        return rotated;
      }

      // Right Left Case
      if (balance < -1 && node.right && price < node.right.key) {
        const rightKey = node.right.key;
        const grandKey = node.right.left ? node.right.left.key : price;
        node.right = this.rotateRight(node.right, stats);
        const rotated = this.rotateLeft(node, stats);
        onRotate?.({
          type: 'ROTATE_RL',
          pivotPrice: node.key,
          affectedPrices: [node.key, rightKey, grandKey],
          detail: `Right-Left imbalance (bf=${balance}) at ${node.key}: right-rotate ${rightKey} then left-rotate ${node.key}`,
        });
        return rotated;
      }

      return node;
    };

    this.root = insertRec(this.root);

    if (created) {
      if (!this.cachedMin || price < this.cachedMin.key) {
        this.refreshExtremes();
      } else if (!this.cachedMax || price > this.cachedMax.key) {
        this.refreshExtremes();
      }
    }

    return { queue: targetQueue!, created };
  }

  public delete(
    price: number,
    stats?: AVLStats,
    onRotate?: (ev: AVLRotationEvent) => void
  ): boolean {
    let deleted = false;

    const minValueNode = (node: AVLNode): AVLNode => {
      let curr = node;
      while (curr.left) {
        if (stats) stats.operationsPerformed += 1;
        curr = curr.left;
      }
      return curr;
    };

    const deleteRec = (node: AVLNode | null, key: number): AVLNode | null => {
      if (!node) return null;

      if (stats) {
        stats.operationsPerformed += 1;
        stats.comparisons += 1;
      }

      if (key < node.key) {
        node.left = deleteRec(node.left, key);
      } else if (key > node.key) {
        node.right = deleteRec(node.right, key);
      } else {
        deleted = true;
        if (!node.left || !node.right) {
          const temp = node.left ? node.left : node.right;
          if (!temp) {
            return null;
          }
          return temp;
        } else {
          const successor = minValueNode(node.right);
          node.key = successor.key;
          node.queue = successor.queue;
          node.right = deleteRec(node.right, successor.key);
        }
      }

      this.updateHeight(node);
      const balance = this.getBalanceFactor(node);

      // Left Left Case
      if (balance > 1 && this.getBalanceFactor(node.left) >= 0) {
        const childKey = node.left!.key;
        const rotated = this.rotateRight(node, stats);
        onRotate?.({
          type: 'ROTATE_LL',
          pivotPrice: node.key,
          affectedPrices: [node.key, childKey],
          detail: `Delete rebalance LL (bf=${balance}) at ${node.key}: right rotation lifts ${childKey}`,
        });
        return rotated;
      }

      // Left Right Case
      if (balance > 1 && this.getBalanceFactor(node.left) < 0) {
        const leftKey = node.left!.key;
        const grandKey = node.left!.right ? node.left!.right.key : leftKey;
        node.left = this.rotateLeft(node.left!, stats);
        const rotated = this.rotateRight(node, stats);
        onRotate?.({
          type: 'ROTATE_LR',
          pivotPrice: node.key,
          affectedPrices: [node.key, leftKey, grandKey],
          detail: `Delete rebalance LR (bf=${balance}) at ${node.key}: left-rotate ${leftKey} then right-rotate ${node.key}`,
        });
        return rotated;
      }

      // Right Right Case
      if (balance < -1 && this.getBalanceFactor(node.right) <= 0) {
        const childKey = node.right!.key;
        const rotated = this.rotateLeft(node, stats);
        onRotate?.({
          type: 'ROTATE_RR',
          pivotPrice: node.key,
          affectedPrices: [node.key, childKey],
          detail: `Delete rebalance RR (bf=${balance}) at ${node.key}: left rotation lifts ${childKey}`,
        });
        return rotated;
      }

      // Right Left Case
      if (balance < -1 && this.getBalanceFactor(node.right) > 0) {
        const rightKey = node.right!.key;
        const grandKey = node.right!.left ? node.right!.left.key : rightKey;
        node.right = this.rotateRight(node.right!, stats);
        const rotated = this.rotateLeft(node, stats);
        onRotate?.({
          type: 'ROTATE_RL',
          pivotPrice: node.key,
          affectedPrices: [node.key, rightKey, grandKey],
          detail: `Delete rebalance RL (bf=${balance}) at ${node.key}: right-rotate ${rightKey} then left-rotate ${node.key}`,
        });
        return rotated;
      }

      return node;
    };

    this.root = deleteRec(this.root, price);
    if (deleted) {
      this._size -= 1;
      // Refresh O(log P) extreme pointers unconditionally because two-child
      // successor swaps may mutate an existing extreme node's key in place.
      this.refreshExtremes();
    }
    return deleted;
  }

  public inOrderAscending(): PriceLevelSummary[] {
    const out: PriceLevelSummary[] = [];
    const walk = (node: AVLNode | null) => {
      if (!node) return;
      walk(node.left);
      out.push({
        price: node.key,
        totalQty: node.queue.totalQty,
        orderCount: node.queue.size,
        orders: node.queue.toPriceLevelOrders(),
      });
      walk(node.right);
    };
    walk(this.root);
    return out;
  }

  public inOrderDescending(): PriceLevelSummary[] {
    const out: PriceLevelSummary[] = [];
    const walk = (node: AVLNode | null) => {
      if (!node) return;
      walk(node.right);
      out.push({
        price: node.key,
        totalQty: node.queue.totalQty,
        orderCount: node.queue.size,
        orders: node.queue.toPriceLevelOrders(),
      });
      walk(node.left);
    };
    walk(this.root);
    return out;
  }

  public toCompactDescending(): Array<{ price: number; orders: Array<{ orderId: string; remainingQty: number; sequence: number }> }> {
    const out: Array<{ price: number; orders: Array<{ orderId: string; remainingQty: number; sequence: number }> }> = [];
    const walk = (node: AVLNode | null) => {
      if (!node) return;
      walk(node.right);
      out.push({ price: node.key, orders: node.queue.toCompactOrders() });
      walk(node.left);
    };
    walk(this.root);
    return out;
  }

  public toCompactAscending(): Array<{ price: number; orders: Array<{ orderId: string; remainingQty: number; sequence: number }> }> {
    const out: Array<{ price: number; orders: Array<{ orderId: string; remainingQty: number; sequence: number }> }> = [];
    const walk = (node: AVLNode | null) => {
      if (!node) return;
      walk(node.left);
      out.push({ price: node.key, orders: node.queue.toCompactOrders() });
      walk(node.right);
    };
    walk(this.root);
    return out;
  }

  public serialize(): SerializedAVLNode | null {
    const ser = (node: AVLNode | null): SerializedAVLNode | null => {
      if (!node) return null;
      return {
        price: node.key,
        height: node.height,
        balanceFactor: this.getBalanceFactor(node),
        totalQty: node.queue.totalQty,
        orderCount: node.queue.size,
        orders: node.queue.toPriceLevelOrders(),
        left: ser(node.left),
        right: ser(node.right),
      };
    };
    return ser(this.root);
  }

  /**
   * Verifies strict BST ordering and AVL height-balance invariant across the entire tree.
   */
  public verifyInvariants(): { valid: boolean; reason: string | null } {
    const check = (
      node: AVLNode | null,
      minKey: number,
      maxKey: number
    ): { valid: boolean; height: number; reason: string | null } => {
      if (!node) return { valid: true, height: 0, reason: null };

      if (node.key <= minKey || node.key >= maxKey) {
        return {
          valid: false,
          height: 0,
          reason: `BST invariant violated at key ${node.key} (expected between ${minKey} and ${maxKey})`,
        };
      }

      const left = check(node.left, minKey, node.key);
      if (!left.valid) return left;

      const right = check(node.right, node.key, maxKey);
      if (!right.valid) return right;

      const expectedHeight = Math.max(left.height, right.height) + 1;
      if (node.height !== expectedHeight) {
        return {
          valid: false,
          height: 0,
          reason: `Height mismatch at key ${node.key}: stored ${node.height}, expected ${expectedHeight}`,
        };
      }

      const bf = left.height - right.height;
      if (Math.abs(bf) > 1) {
        return {
          valid: false,
          height: 0,
          reason: `AVL balance violated at key ${node.key}: bf=${bf}`,
        };
      }

      return { valid: true, height: expectedHeight, reason: null };
    };

    const res = check(this.root, -Infinity, Infinity);
    return { valid: res.valid, reason: res.reason };
  }
}
