import { useState } from 'react';
import { arrange, type LootRow } from './loot-worth';

// The rows by worth, in an order that's kept, so a row only moves when it clearly passes another
// (arrange). While prices load (`priced` false) they stand in the order they came.
export function useArranged(rows: LootRow[], priced: boolean): LootRow[] {
  // Updated during render, React's pattern for state that follows a prop.
  const [order, setOrder] = useState<string[]>([]);
  const arranged = arrange(rows, order);
  const names = arranged.map((row) => row.name);
  if (priced && names.join('\n') !== order.join('\n')) setOrder(names);
  return arranged;
}
