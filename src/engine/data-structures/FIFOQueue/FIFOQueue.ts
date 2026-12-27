import { Order, PriceLevelOrder } from '../../models/types';

/**
 * Node inside a doubly linked list FIFO queue for a single price level.
 * Holding a direct reference to this node inside the Hash Map enables O(1) cancellation.
 */
export class OrderQueueNode {
  public readonly order: Order;
  public prev: OrderQueueNode | null = null;
  public next: OrderQueueNode | null = null;

  constructor(order: Order) {
    this.order = order;
  }
}

/**
 * Doubly-linked-list FIFO queue representing all resting orders at one integer price level.
 * Supports O(1) enqueue, O(1) dequeue, O(1) peek, and O(1) arbitrary node removal.
 */
export class FIFOQueue {
  private head: OrderQueueNode | null = null;
  private tail: OrderQueueNode | null = null;
  private _size = 0;
  private _totalQty = 0;

  public get size(): number {
    return this._size;
  }

  public get totalQty(): number {
    return this._totalQty;
  }

  public isEmpty(): boolean {
    return this._size === 0;
  }

  public peek(): OrderQueueNode | null {
    return this.head;
  }

  public enqueue(order: Order): OrderQueueNode {
    const node = new OrderQueueNode(order);
    if (!this.tail) {
      this.head = node;
      this.tail = node;
    } else {
      node.prev = this.tail;
      this.tail.next = node;
      this.tail = node;
    }
    this._size += 1;
    this._totalQty += order.remainingQty;
    return node;
  }

  public dequeue(): OrderQueueNode | null {
    if (!this.head) {
      return null;
    }
    const removed = this.head;
    this.removeNode(removed);
    return removed;
  }

  public removeNode(node: OrderQueueNode): void {
    if (node.prev) {
      node.prev.next = node.next;
    } else if (this.head === node) {
      this.head = node.next;
    }

    if (node.next) {
      node.next.prev = node.prev;
    } else if (this.tail === node) {
      this.tail = node.prev;
    }

    node.prev = null;
    node.next = null;
    this._size -= 1;
    this._totalQty -= node.order.remainingQty;
    if (this._totalQty < 0) {
      this._totalQty = 0;
    }
  }

  /**
   * Adjust aggregate quantity cleanly after a partial fill on a resting node.
   */
  public reduceQty(delta: number): void {
    this._totalQty -= delta;
    if (this._totalQty < 0) {
      this._totalQty = 0;
    }
  }

  public getPosition(targetOrderId: string): number {
    let idx = 0;
    let curr = this.head;
    while (curr) {
      if (curr.order.orderId === targetOrderId) {
        return idx;
      }
      idx += 1;
      curr = curr.next;
    }
    return -1;
  }

  public toPriceLevelOrders(): PriceLevelOrder[] {
    const out: PriceLevelOrder[] = [];
    let curr = this.head;
    while (curr) {
      out.push({
        orderId: curr.order.orderId,
        side: curr.order.side,
        price: curr.order.price,
        quantity: curr.order.quantity,
        remainingQty: curr.order.remainingQty,
        sequence: curr.order.sequence,
        status: curr.order.status,
      });
      curr = curr.next;
    }
    return out;
  }

  public toCompactOrders(): Array<{ orderId: string; remainingQty: number; sequence: number }> {
    const out: Array<{ orderId: string; remainingQty: number; sequence: number }> = [];
    let curr = this.head;
    while (curr) {
      out.push({
        orderId: curr.order.orderId,
        remainingQty: curr.order.remainingQty,
        sequence: curr.order.sequence,
      });
      curr = curr.next;
    }
    return out;
  }
}
