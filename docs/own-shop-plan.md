# Plan: what your own shop has for sale

Steps 1 and 2 built 2027-01-01. Selling mode itself is in [selling-plan.md](selling-plan.md).

## The idea

While your own shop is open, the scan panel lists what's in it, each with the cheapest price you've
scanned in other shops this week, so you see when someone undercuts you, and what sold.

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

## Step 2: what sold, 2027-01-01

Built from one screenshot of a real first sale: a scroll for 3,999, of which 3,880 came in. Two places
tell of a sale, and the panel uses both (`src/inventory/shop-sales.ts`):

- **The shop's own list** greys out a listing that sold, with its price. That needs nothing opened.
- **The Sold Items window** has the buyer, how many, and the totals before and after the 3% fee. It
  opens right beside the shop, four rows at a time, the totals in the row after the last sale.
  `electron/reading/sold-items.ts` reads it in the same look as the shop, so there is no second
  request and nothing to switch on. Totals that don't fit the fee were misread, and are left out.

A sold listing moves from the for-sale list to **Sold** under it, and out of the count and the total.
What you received is the game's figure once it's been seen, or the prices less the fee when more has
sold since. A sale's name is cut off, so a buyer is named only when one row fits it. Bundles bought
from a listing that still has some left show on its line ("2 sold").

Choosing the list alone would have been less work, but it can't tell who bought, or that part of a
listing sold. The Sold Items window alone would only work while you have it open.

Like the for-sale list, it lasts as long as the shop's window is open. Nothing is stored.

## Left

- Try it live, scrolling through the shop and while setting one up.
- Not seen yet: Sold Items with more than four rows, one dragged elsewhere, and a listing with several
  bundles of which some sold.
- **A sales history** that outlives the shop needs a table.
- Your My shop list still shows lines that are in the shop already (the backlog in
  [plan.md](plan.md#backlog) has ticking them off).
