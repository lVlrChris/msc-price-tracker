# Plan: what your own shop has for sale

Step 1 built 2027-01-01. Selling mode itself is in [selling-plan.md](selling-plan.md).

## The idea

While your own shop is open, the scan panel lists what's in it, each with the cheapest price you've
scanned in other shops this week, so you see when someone undercuts you. Later also what sold.

## Agreed, 2027-01-01

- First the for-sale list. Sales come once it's known what the game's Sold Items screen shows.
- **Your rows are still never saved as prices:** they would pull the suggested price towards your own.

## Step 1: the for-sale list

1. **Reading** (`src/scan/own-shop-reader.ts`). A look whose list changed goes to main as any shop
   does, marked `mine` (`shared/own-shop.d.ts`). Main reads and settles the rows the same way, and
   skips the save, the watchlist and storing a tooltip's item (`electron/scan/shop-visit.ts`). Only the
   list's pixels are compared, since your character moves in the window above it.
2. **One list from several looks** (`src/inventory/shop-stock.ts`). The window shows 6 rows, so each
   look is a stretch of the list, placed by the rows it shares with what's known. That keeps two
   identical listings apart and drops one you take out or reprice. Counting listings, as a visit's
   save does, is simpler, but never forgets one. A jump that shares no rows leaves a gap until you
   scroll through it.
3. **The ends of the list** come from the scrollbar (`src/scan/shop-scrollbar.ts`) or an empty slot.
   Until both are seen with no gap between, the panel says to scroll through the rest.
4. **Showing** (`src/inventory/ForSale.tsx`): in the selling view, above your My shop list.

It lasts as long as the shop's window is open: nothing is stored, so there's no table for it.

Checked on three screenshots of a real shop with 11 rows in view, through the real OCR, icon matching
and name matching: every item, price and quantity was right. Not yet tried in a live scan.

## The hovered item, 2027-01-01

The block above the lists was mostly empty until you hovered something. Picked from three mockups: a
**price line**, with this week's other listings as dots and your price marked among them
(`src/inventory/price-line.ts` places them, `PriceLine.tsx` draws them). A slim strip would have left
more room for the list, and a "worth adding" list would have filled the empty state, but neither shows
where your price falls. The line ends at twice the typical price, and counts what's past it: one dear
listing would otherwise squash the cheap end, where you pick your price.

The hover line that stood above the block is gone: a tooltip it couldn't tell now says so inside it.

## Left

- Try it live, scrolling through the shop and while setting one up.
- **Sales:** needs a picture of the Sold Items screen, and of a row that sold in your own shop.
  Until then a row the game greys out shows as sold, as in other shops, and leaves the count and total.
- Your My shop list still shows lines that are in the shop already (the backlog in
  [plan.md](plan.md#backlog) has ticking them off).
