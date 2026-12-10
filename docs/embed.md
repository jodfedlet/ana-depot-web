# Embedding the storefront

The catalog can be shown on another website. It uses the same public catalog API and the same product cards as the shop. It does not expose administration, prices that were not returned by the API, or staff data.

## Page

```
https://<shop>/embed/catalog
```

The language follows the visitor's choice and browser. `?lang=fr`, `?lang=ht` or `?lang=en` sets it.

## iframe

Framing is refused everywhere except `/embed/*` (and the former `/fr/embed/*`, `/ht/embed/*` addresses, which redirect inside the frame). Those addresses allow the shop itself (`'self'`) and the origins in `EMBED_ALLOWED_ORIGINS` (comma-separated `https://` origins). An unknown or non-http value is ignored.

```html
<iframe
  src="https://shop.example/embed/catalog?lang=fr"
  title="Ana Dépôt"
  style="width: 100%; min-height: 720px; border: 0"
></iframe>
```

Set this on the shop deployment, not in the database:

```
EMBED_ALLOWED_ORIGINS=https://partner.example
```

Without that variable, only a page on the shop's own origin can frame the catalog.

## Direct link

The same URL works as a normal page when it is opened on its own. Product names, prices, currency and the reservation action are the ones the storefront already uses. There is no second pricing or stock implementation.

Render cannot express this exception (it cannot remove a header for one path): embedding needs a host that can, such as Cloudflare.
