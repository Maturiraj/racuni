# Maturiraj/racuni

Prijava i oporavak računa

Ovo je modul aplikacije Maturiraj. Paketi, okvir i zaključane verzije modula su u [app](https://github.com/Maturiraj/app), koji mora biti kloniran pokraj ovog repozitorija, na grani `plan/v1-integracija`.

## Opseg

- Mape: `app/api/account/`, `app/api/family/`, `app/api/session/`, `app/auth/`, `app/login/`, `app/nova-lozinka/`, `app/obitelj/`, `app/odabir-uloge/`, `app/prijava/`, `app/racun/`, `app/zaboravljena-lozinka/`, `components/auth/`, `components/obitelj/`, `lib/auth/`, `lib/family/`.
- Pojedinačne datoteke: `lib/hooks/useAuth.js`.
- Uvoz `@/...` može voditi u drugi modul. Vlasnika pokazuje `../app/integration/ownership.json`, a tuđu datoteku mijenjaj u njezinu repozitoriju.
- Prijava i sesije traže neovisan pregled prije PR-a.

## Provjera

Jednom pokreni `npm ci` u `../app`, zatim iz ovog repozitorija:

```
node ../app/scripts/integration/provjeri-modul.mjs
```

- Modul još nema svojih testova, pa ovo pokreće sve testove aplikacije. Nove dodaj u `__tests__/racuni/`.
- `--dev` pokreće aplikaciju i prati izmjene.

## Rad

- Jedan zadatak, jedna grana (`feat/`, `fix/` ili `chore/`), PR prema `main`. Ne spajaj bez izričitog zahtjeva.
- PR se spaja opcijom *Create a merge commit*, jer `app` pamti točan commit.
- Nakon spajanja `app` preuzima verziju: `npm run sastavi -- --zakljucaj racuni` i PR u `app`.
- Traži simbol (`rg -l`), zatim čitaj samo potreban raspon redaka.
