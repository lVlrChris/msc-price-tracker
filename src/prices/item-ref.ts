import type { ItemRef } from '../../shared/types';

// Tells items apart: an item, or a raw name with no item. The prefixes keep an item id
// from ever equalling a name.
export function itemKey(item: ItemRef): string {
  return item.itemId !== null ? `item:${item.itemId}` : `name:${item.name}`;
}
