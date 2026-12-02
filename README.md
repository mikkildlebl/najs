# najs.

En pluggsida: klistra in det du ska ha prov på, så förhör najs dig på det.

## Så funkar det

1. **Nytt prov**: klistra in anteckningar, en text ur boken, en instuderingslista eller glosor (eller ladda upp en textfil).
2. Välj hur många frågor du vill ha och vilken sort: flerval, sant/falskt, skriv svaret eller blandat.
3. **Plugga**: najs ställer frågorna en i taget och förklarar rätt svar. Frågor du svarar fel på kommer tillbaka lite senare i samma runda, tills du kan dem.
4. Efteråt ser du hur många du hade rätt på direkt och kan öva bara på de du missade.

Proven sparas i webbläsaren (localStorage), så de finns kvar till nästa gång.

### Två sätt att göra frågor

- **Med Claude (rekommenderas):** lägg in en API-nyckel från [platform.claude.com](https://platform.claude.com/settings/keys) under *Inställningar*. Claude läser materialet och gör förståelsefrågor med förklaringar. Nyckeln sparas bara i din webbläsare och skickas direkt till Anthropic.
- **Utan nyckel:** najs gör enklare frågor själv. Lucktext av vanlig text (årtal, namn, nyckelord) och glosfrågor av listor med en glosa eller ett begrepp per rad:

  ```
  fotosyntes – när växter gör socker av ljus, vatten och koldioxid
  la maison – huset
  ```

Tangentbord: `1`–`4` väljer alternativ, `S`/`F` för sant/falskt och `Enter` går vidare.

## Köra lokalt

```bash
npm install
npm run dev
```

`npm run build` bygger en statisk sida till `dist/`.

## Publicera

`.github/workflows/pages.yml` bygger och publicerar sidan på GitHub Pages vid varje push till `main`. GitHub Pages kräver ett publikt repo (eller ett betalt GitHub-konto), så flödet hoppas över så länge repot är privat. För att slå på det: gör repot publikt och välj *Settings → Pages → Source: GitHub Actions*.
