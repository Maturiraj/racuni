# Odabir prijave

Port `lib/auth/prijavaNacin.js` odabire zaslon prema prvoj dekodiranoj
vrijednosti parametra nacin. Pozivatelj obrađuje URLSearchParams i za
odsutni parametar predaje prazan niz.

## Provjera

Blood 0.0.30 uz Clang i Node 24. Iz korijena repozitorija pokrenuti

```sh
bash lib/auth/blood/run.sh
```

Usporedba koristi izvor iz iste revizije. Ovaj izdvojeni kod još nije povezan s aktivnim rutama.
