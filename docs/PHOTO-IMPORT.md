# Bringing your own RV photos over from your Outdoorsy listings

Outdoorsy blocks automated downloads from our build environment, and we do not try to get around that. These steps run in **your own browser**,
on your own listing, and save your photos to your computer. You then add the whole folder to the website in one step.
Only use photos you took or have permission to use.

Listings:
- 2020 Fleetwood Fortis 33HB: `https://www.outdoorsy.com/rv-rental/san-marcos_ca/2020_fleetwood_fortis_398356-listing` (about 56 photos)
- 2012 Winnebago Adventurer: `https://www.outdoorsy.com/rv-rental/san-marcos_ca/2012_winnebago_adventurer_501768-listing` (about 19 photos)

Use a **desktop or laptop** with Chrome or Edge. Phones can't run the helper. About 5 minutes per RV.

## Step 1: Save the photos (one paste per listing)
1. Open the listing in Chrome and scroll once to the bottom, so all photos load.
2. Press **F12** (Mac: ⌥⌘J) and click the **Console** tab. If Chrome asks, type `allow pasting` and press Enter.
3. Paste the script below and press Enter. When Chrome asks **"Download multiple files?"**, click **Allow**.
4. The photos download as `rv-photo-01.jpg`, `rv-photo-02.jpg`, … in listing order, at the largest size the listing offers.
   A file `rv-listing-text.txt` with the listing's title and description text also downloads, for checking our wording.
5. Move the files into a folder per RV, e.g. `Fortis photos` and `Winnebago photos`.

```js
(async () => {
  const seen = new Map();
  const add = (u) => {
    if (!u || !/^https?:/.test(u) || !/\.(jpe?g|png|webp)(\?|$)|\/image\/upload\//i.test(u)) return;
    if (/logo|avatar|icon|sprite|badge|placeholder|profile/i.test(u)) return;
    // Cloudinary-style URLs: drop resize/crop steps to get the full-size original.
    const full = u.replace(/\/image\/upload\/((?:[a-z]{1,3}_[^/]+\/)+)/i, "/image/upload/").split("?")[0];
    const key = full.split("/").pop();
    if (!seen.has(key)) seen.set(key, full);
  };
  document.querySelectorAll("img").forEach((i) => { add(i.currentSrc || i.src); (i.srcset || "").split(",").forEach((s) => add(s.trim().split(" ")[0])); });
  document.querySelectorAll("source").forEach((s) => (s.srcset || "").split(",").forEach((x) => add(x.trim().split(" ")[0])));
  (document.documentElement.innerHTML.match(/https?:\/\/[^"'\s)\\]+?\.(?:jpe?g|png|webp)/gi) || []).forEach(add);
  const urls = [...seen.values()];
  console.log(`Found ${urls.length} images. Downloading…`);
  const save = (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  let n = 0;
  for (const u of urls) {
    try {
      const r = await fetch(u, { mode: "cors" });
      const b = await r.blob();
      if (!b.type.startsWith("image/") || b.size < 30000) continue; // skip tiny icons/thumbnails
      n++; save(b, `rv-photo-${String(n).padStart(2, "0")}.${b.type.includes("png") ? "png" : b.type.includes("webp") ? "webp" : "jpg"}`);
      await new Promise((res) => setTimeout(res, 350));
    } catch (e) { console.warn("Could not download", u); }
  }
  const text = [document.title, location.href, "", document.querySelector('meta[name="description"]')?.content || "", "", document.querySelector("main")?.innerText || document.body.innerText].join("\n");
  save(new Blob([text], { type: "text/plain" }), "rv-listing-text.txt");
  console.log(`Done: ${n} photos saved.`);
})();
```

**If it saves fewer photos than the listing shows** (Outdoorsy may change its page at any time, and we could not test the script against the live page from here):
open the listing's photo gallery, click through every photo once, and run the script again. Or download the photos from your
Outdoorsy host account's listing editor, or simply use the original files from your phone or camera, which is the best quality anyway.

## Step 2: Add the folder to the website (one step per RV)
1. Owner dashboard → **Fleet** → choose the RV → **Photos** → **Choose folder** (or **Select photos** and select all).
2. Tick "I own these photos or have permission to use them" → **Upload**. A progress bar shows each photo. Repeats, such as the
   same photo at two sizes, are skipped automatically. Every photo is optimized for phones and desktops, location data is removed,
   and a full-resolution copy is kept privately. Nothing links to Outdoorsy.
3. Use **Make cover** on the best exterior photo: it becomes the homepage and listing hero. Use ← → to reorder, and set each photo's
   section (exterior, interior, amenity) and description. Descriptions help Google and screen-reader users.
4. Check the description, specifications and amenities against the `rv-listing-text.txt` file and your own knowledge,
   then tick **"I've verified the specs and description"**. We do not copy reviews or ratings from Outdoorsy.

A developer alternative for a folder on a computer with the project installed: `npm run photos:import -- <rv-slug> <folder>`.
