/**
 * Product image manager — LOCAL STACK (real API, local Supabase Auth, MinIO standing in for R2; NOT a real-R2 test).
 * Covers: pictures chosen BEFORE the first save (sent right after it), type refusal, primary image, replace, remove,
 * and the failure a blocked storage origin produces (a CORS-refused PUT is only a network error to the browser: the message must name the storage, not the Internet connection).
 * Run: `npm run e2e:images` with the same environment as `npm run e2e:admin`.
 */
import { admin, bodyText, check, env, launch, makePng, newPage, results, section, settle } from "../storefront/lib.mjs";
import os from "node:os";
import fs from "node:fs";

const browser = await launch();
const stamp = Date.now();
const png = (n, rgb) => makePng(`${os.tmpdir()}/e2e-img-${n}-${stamp}.png`, rgb);
const [a, b, c, d] = [await png("a", [200, 60, 50]), await png("b", [40, 90, 180]), await png("c", [60, 160, 80]), await png("d", [230, 190, 40])];
const txt = `${os.tmpdir()}/e2e-notes-${stamp}.txt`; fs.writeFileSync(txt, "not an image");
const images = async (id) => ((await admin("GET", `/admin/products/${id}`)).body.images ?? []).sort((x, y) => x.position - y.position);

try {
  section("Product images: staged upload, primary, replace, remove, storage failure");
  const { ctx, page } = await newPage(browser);
  await page.goto(`${env.WEB}/auth/login?next=%2Fadmin%2Fproducts%2Fnew&lang=fr`);
  await settle(page);
  await page.getByLabel("E-mail").fill(env.STAFF_EMAIL);
  await page.getByLabel("Mot de passe", { exact: true }).fill(env.STAFF_PASSWORD);
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  await page.waitForURL(/\/admin\/products\/new/, { timeout: 20000 });
  await settle(page, 900);

  const firstCategory = (await admin("GET", "/admin/categories?size=100")).body.items.find((x) => x.active && (x.attributes ?? []).every((at) => !at.required));
  await page.getByLabel("Catégorie du produit").selectOption({ label: firstCategory.name.fr });
  await settle(page, 900);
  await page.getByLabel("Nom (français)").fill(`Images E2E ${stamp}`);
  await page.getByLabel("Nom (créole haïtien)").fill(`Imaj E2E ${stamp}`);
  await page.getByLabel("Prix de détail (HTG)").fill("900.00");

  check("a NEW product no longer asks to save first: pictures can be chosen now", !/Enregistrez d'abord/.test(await bodyText(page)) && (await page.locator("section#sec-images input[type=file]").count()) === 1);
  await page.locator("section#sec-images input[type=file]").setInputFiles([a, b, txt]);
  await page.waitForFunction(() => document.querySelectorAll("section#sec-images [data-testid=image-list] > li img").length >= 2);
  const t1 = await bodyText(page);
  check("two pictures are previewed locally; the text file is refused by name", (await page.locator("section#sec-images [data-testid=image-list] > li img").count()) === 2 && /e2e-notes-.*\.txt/.test(t1) && /pas une image JPEG, PNG ou WebP/.test(t1));
  await page.locator("section#sec-images [data-testid=image-list] > li").nth(1).getByRole("button", { name: "Définir comme principale" }).click();
  check("choosing the second picture as primary moves the badge", (await page.locator("section#sec-images [data-testid=image-list] > li").first().getByText("Image principale").count()) === 1 && (await page.locator("section#sec-images [data-testid=image-list] > li").nth(1).getByRole("button", { name: "Définir comme principale" }).count()) === 1);
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  await page.waitForURL(/products\/[0-9a-f-]{36}/, { timeout: 30000 });
  const id = page.url().match(/products\/([0-9a-f-]{36})/)[1];
  await settle(page, 1500);
  let imgs = await images(id);
  check("both pictures were sent right after the first save and attached by the backend", imgs.length === 2, `${imgs.length}`);

  // replace the second picture
  const before = imgs.map((x) => x.id);
  const chooser = page.waitForEvent("filechooser");
  await page.locator("section#sec-images [data-testid=image-list] > li").nth(1).getByRole("button", { name: "Remplacer l'image" }).click();
  await (await chooser).setFiles(c);
  await page.waitForFunction(() => !document.querySelector("section#sec-images [role=status] progress, section#sec-images [style*='width']"), null, { timeout: 30000 }).catch(() => {});
  await settle(page, 2500);
  imgs = await images(id);
  check("replacing keeps two pictures, in the same place, and the old one is gone", imgs.length === 2 && imgs[0].id === before[0] && imgs[1].id !== before[1], `${before.join(",")} -> ${imgs.map((x) => x.id).join(",")}`);

  // make the second primary
  const second = imgs[1].id;
  await page.locator("section#sec-images [data-testid=image-list] > li").nth(1).getByRole("button", { name: "Définir comme principale" }).click();
  await settle(page, 1800);
  imgs = await images(id);
  check("'set as primary' is saved by the backend", imgs[0].id === second, imgs.map((x) => x.id).join(","));

  // storage failure: the browser sees only a network error (this is what a bucket without this site's origin in its CORS rule produces)
  // any presigned PUT of a product image, whichever object store the stack uses (MinIO locally, R2 against a real bucket)
  const storagePut = /\/product-images\/[^?]+\?[^#]*X-Amz-Signature=/;
  await page.route(storagePut, (r) => r.abort("failed"));
  await page.locator("section#sec-images input[type=file]").setInputFiles(d);
  await page.locator("section#sec-images [role=alert]").first().waitFor({ timeout: 20000 });
  const err = await page.locator("section#sec-images [role=alert]").first().innerText();
  check("a blocked storage is reported as a STORAGE problem (CORS), not as 'check your Internet connection'", /stockage/i.test(err) && /CORS/.test(err) && !/Internet/i.test(err), err);
  check("nothing was attached by the failed attempt", (await images(id)).length === 2);
  await page.unroute(storagePut);
  await page.locator("section#sec-images").getByRole("button", { name: "Réessayer" }).click();
  // a real object store takes longer than a local one (ticket, PUT, then completion reads, re-encodes and writes): wait for the result, bounded
  let afterRetry = 0;
  for (let i = 0; i < 40 && afterRetry !== 3; i++) { await settle(page, 500); afterRetry = (await images(id)).length; }
  check("'Try again' completes the same file once the storage accepts it", afterRetry === 3, String(afterRetry));

  // remove one
  await page.locator("section#sec-images [data-testid=image-list] > li").last().getByRole("button", { name: "Retirer l'image" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Supprimer", exact: true }).click();
  await settle(page, 2000);
  check("removing a picture is confirmed, then saved", (await images(id)).length === 2);
  await ctx.close();
} catch (e) { check("images: script", false, String(e.stack ?? e).split("\n").slice(0, 3).join(" | ")); }
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
