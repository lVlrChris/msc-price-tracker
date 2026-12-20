import { useEffect, useRef, useState } from 'react';
import type { InventoryOverview, ShopListItem } from '../../shared/types';

// What you have, this week's prices for it, and your shop list (electron/prices/inventory-overview.ts),
// kept up to date, with the shop list's saves. Shared by the Inventory tab and the scan panel's
// selling view (docs/selling-plan.md), so both say the same.

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export type InventoryData = {
  overview: InventoryOverview | null; // null until the first load
  error: string | null;
  saveLine: (line: ShopListItem) => Promise<void>;
  removeLines: (itemIds: number[]) => Promise<void>;
};

// Loads again when a scan saves a change to your inventory, when changes arrive from another device
// (all three kinds show here: slots, shop lines and prices), and when the window comes back to
// the front (the main window), where the shop list may have changed in the other window.
export function useInventoryOverview(): InventoryData {
  const [overview, setOverview] = useState<InventoryOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Loads can overlap (a scan saves slots quickly): only the newest one's answer is shown.
  const latest = useRef(0);

  useEffect(() => {
    let current = true;
    const load = () => {
      const n = ++latest.current;
      window.shellApi
        .getInventoryOverview()
        .then((result) => {
          if (current && n === latest.current) {
            setOverview(result);
            setError(null);
          }
        })
        .catch((err) => {
          if (current && n === latest.current) setError(errorText(err));
        });
    };
    load();
    window.addEventListener('focus', load);
    const unsubscribe = window.shellApi.onInventoryChanged(load);
    const stopSynced = window.shellApi.onSyncedData(load);
    return () => {
      current = false;
      window.removeEventListener('focus', load);
      unsubscribe();
      stopSynced();
    };
  }, []);

  // Saves a shop line and shows it at once. A refused save puts the list back as it was.
  const saveLine = async (line: ShopListItem) => {
    const before = overview;
    setOverview(
      (prev) =>
        prev && {
          ...prev,
          shopList: prev.shopList.some((e) => e.itemId === line.itemId)
            ? prev.shopList.map((e) => (e.itemId === line.itemId ? line : e))
            : [...prev.shopList, line],
        },
    );
    try {
      setError(null);
      await window.shellApi.setShopListEntry({
        itemId: line.itemId,
        quantity: line.quantity,
        bundle: line.bundle,
        price: line.price,
      });
    } catch (err) {
      setOverview(before);
      setError(errorText(err));
    }
  };

  // Takes lines out at once, one call each: a shop holds 18, so there's no need for a batch.
  const removeLines = async (itemIds: number[]) => {
    const gone = new Set(itemIds);
    setOverview(
      (prev) => prev && { ...prev, shopList: prev.shopList.filter((e) => !gone.has(e.itemId)) },
    );
    try {
      setError(null);
      await Promise.all(itemIds.map((itemId) => window.shellApi.removeShopListEntry(itemId)));
    } catch (err) {
      setError(errorText(err));
    }
  };

  return { overview, error, saveLine, removeLines };
}
