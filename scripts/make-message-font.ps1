# Draws the font of the game's loot and EXP messages (bottom right of the screen) into
# src/training/message-font.json: Arial, 12 px, without smoothing. The game has Windows draw it,
# so Windows can draw the very same pixels here, for every character, also ones never seen in a
# frame. Run again only if the game's font changes:
#   powershell -ExecutionPolicy Bypass -File scripts/make-message-font.ps1
#
# Per character: w, how far the next one is to the right, x, where its pixels start (can be
# negative), and its rows from the top of the line, # lit and . not.
param([string]$Out = "$PSScriptRoot/../src/training/message-font.json")

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Collections.Generic; using System.Drawing;
using System.Runtime.InteropServices;
public static class MessageFont {
  [DllImport("gdi32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateFontW(int height,
    int width, int esc, int orient, int weight, uint italic, uint underline, uint strike,
    uint charset, uint outPrecision, uint clip, uint quality, uint pitch, string face);
  [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
  [DllImport("gdi32.dll", CharSet = CharSet.Unicode)] static extern bool TextOutW(IntPtr dc, int x, int y, string s, int n);
  [DllImport("gdi32.dll")] static extern uint SetTextColor(IntPtr dc, uint colour);
  [DllImport("gdi32.dll")] static extern int SetBkMode(IntPtr dc, int mode);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr o);
  [DllImport("gdi32.dll", CharSet = CharSet.Unicode)] static extern bool GetCharWidth32W(IntPtr dc, uint a, uint b, int[] w);
  const int Left = 10, Width = 40, Height = 16;
  public static string Draw(char c) {
    using (var bmp = new Bitmap(Width, Height)) using (var g = Graphics.FromImage(bmp)) {
      g.Clear(Color.Black);
      var dc = g.GetHdc();
      var font = CreateFontW(-12, 0, 0, 0, 400, 0, 0, 0, 0, 0, 0, 3 /* no smoothing */, 0, "Arial");
      var before = SelectObject(dc, font);
      SetTextColor(dc, 0xffffff); SetBkMode(dc, 1);
      TextOutW(dc, Left, 0, c.ToString(), 1);
      var w = new int[1]; GetCharWidth32W(dc, c, c, w);
      SelectObject(dc, before); DeleteObject(font);
      g.ReleaseHdc(dc);
      int from = Width, to = -1;
      for (int y = 0; y < Height; y++) for (int x = 0; x < Width; x++)
        if (bmp.GetPixel(x, y).R > 128) { from = Math.Min(from, x); to = Math.Max(to, x); }
      var rows = new List<string>();
      if (to >= 0) for (int y = 0; y < Height; y++) {
        var row = "";
        for (int x = from; x <= to; x++) row += bmp.GetPixel(x, y).R > 128 ? '#' : '.';
        rows.Add("\"" + row + "\"");
      }
      return "{ \"w\": " + w[0] + ", \"x\": " + (to < 0 ? 0 : from - Left) + ", \"rows\": [" + String.Join(", ", rows) + "] }";
    }
  }
}
'@
$lines = 32..126 | ForEach-Object {
  $key = [string][char]$_
  if ($key -eq '"' -or $key -eq '\') { $key = "\$key" }
  "  `"$key`": $([MessageFont]::Draw([char]$_))"
}
[IO.File]::WriteAllText($Out, "{`n" + ($lines -join ",`n") + "`n}`n")
