# najs.

En pluggsida: klistra in det du ska ha prov på, så förhör najs dig på det.

## Så funkar det

1. **Nytt prov**: klistra in anteckningar, en text ur boken, en instuderingslista eller glosor (eller ladda upp en textfil).
2. Låt Claude göra frågorna (se nedan).
3. **Spela Klättra** 🏔️: sju öppna frågor med många rätta svar, till exempel ”Nämn en orsak till …”. Skriv ett eget svar innan tiden (30 sekunder) tar slut. Ett självklart svar ger 10 poäng, ett ovanligt men rätt svar upp till 100. Poängen tar dig uppför berget, och efter varje fråga ser du alla rätta svar med en kort förklaring, så du lär dig mer för varje runda.
4. **Förhör mig**: vanliga frågor (flerval, sant/falskt, skriv svaret) en i taget. Frågor du svarar fel på kommer tillbaka lite senare i samma runda, tills du kan dem.

Proven sparas i webbläsaren (localStorage), så de finns kvar till nästa gång.

### Tre sätt att göra frågor

- **Claude, via kopiera och klistra in (standard):** najs gör en färdig text med ditt material och instruktioner. Kopiera den till [claude.ai](https://claude.ai/new), skicka, och klistra in Claudes svar på sidan. Det funkar med ett vanligt Claude-konto, utan API-nyckel.
- **Claude, automatiskt:** lägg in en API-nyckel från [platform.claude.com](https://platform.claude.com/settings/keys) under *Inställningar*, så gör najs allt själv. Nyckeln sparas bara i din webbläsare och skickas direkt till Anthropic. Det kostar lite API-pengar varje gång du skapar frågor.
- **najs, utan AI:** bara enklare förhörsfrågor, inget spel. Lucktext av vanlig text (årtal, namn, nyckelord) och glosfrågor av listor med en glosa eller ett begrepp per rad:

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
