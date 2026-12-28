# HEHKU — Hiljaisuuden puutarha

Rauhallinen selainpeli: kerää levottomat valonsäikeet pitämällä hengityspainiketta pohjassa ja vapauta ne kukiksi. Ei aikapainetta, ei epäonnistumista, ei väärää tapaa pelata.

![HEHKUn aloitusnäyttö](docs/kuvat/aloitus.jpg)

## ✨ Ominaisuudet

- **6 etenevää puutarhaa** — Aamukasteesta Sisäiseen aurinkoon, jokaisella oma maisema, kukkalaji ja mekaniikka
- **Kaksikielinen käyttöliittymä (FI / EN)** — kielivalitsin aloitusnäytössä, valinta tallentuu
- **Kolme vaihetta joka puutarhassa** — valot saapuvat vähitellen, ja puutarha herää hämärästä kukka kukalta
- **Vapaa hetki** — ei tavoitetta: seuraa hengitysrengasta (4 s sisään, 6 s ulos) ja kasvata oma puutarha, joka tallentuu
- **Hengitysmekaniikka** — pidä pohjassa (sisäänhengitys kerää valosäikeitä), vapauta (istuttaa kukat). Pitkä hengitys kantaa kauemmas ja rauhoittaa lähellä olevat säikeet
- **Oma äänimaisema jokaisella puutarhalla** — linnut, kuplat, tippuva vesi, tuuli, sirkat ja hiillos
- **Erilaiset valosäikeet** — ujot vetäytyvät, jos niitä kiirehtii, kiertävät kulkevat kaarissa ja kaikuvat kutsuvat muut luokseen
- **Tyyneyspulssi** (puutarhat 3+) — rauhoita läheiset säikeet `E`-näppäimellä tai pulssipainikkeella
- **Koko näyttö** — `F` pelin aikana
- **Kaikki proseduraalista** — maisemat, kukat, valosäikeet ja Web Audio -äänimaisema generoidaan koodissa, ei ulkoisia assetteja
- **Saavutettavuusominaisuudet** — näppäimistöohjaus, ARIA-tiedotteet, dialogien sisälle rajattu fokus ja rauhallisemman liikkeen asetus, joka pysäyttää koristeanimaatiot ja poistaa hiukkas- ja rengastehosteet. Pelin liikkuminen säilyy käytössä. Kattavaa saavutettavuusauditointia ei ole tehty.
- **Paikallinen tallennus** — avatut ja omat puutarhat, kieli, äänet ja liikeasetukset vain `localStorage`:ssa; tallennuksen ollessa estetty peli toimii ja asetukset säilyvät nykyisen istunnon ajan

## 🌸 Puutarhat

| ![Aamukaste](docs/kuvat/aamukaste.jpg)<br>**Aamukaste** | ![Syvä vesi](docs/kuvat/syva-vesi.jpg)<br>**Syvä vesi** |
| :---: | :---: |
| ![Sammalholvi](docs/kuvat/sammalholvi.jpg)<br>**Sammalholvi** | ![Revontuliverho](docs/kuvat/revontuliverho.jpg)<br>**Revontuliverho** |
| ![Tähtiniitty](docs/kuvat/tahtiniitty.jpg)<br>**Tähtiniitty** | ![Sisäinen aurinko](docs/kuvat/sisainen-aurinko.jpg)<br>**Sisäinen aurinko** |

## 🚀 Käynnistys

Vaatii **Node.js 20.19+ tai 22.12+** -version (suosituksena tuettu LTS-versio).

Windowsissa kaksoisklikkaa **`start-dev.bat`** — se asentaa riippuvuudet tarvittaessa, käynnistää dev-serverin ja avaa pelin selaimessa. Komentoriviä ei tarvita.

Tai manuaalisesti:

```bash
npm ci
npm run dev      # → http://localhost:5173
```

Muut komennot:

```bash
npm run build    # tyyppitarkistus + tuotantobuild → dist/
npm run preview  # tarjoile tuotantobuild paikallisesti
```

Tai kaksoisklikkaa **`start-preview.bat`** tuotantoversion rakentamiseen ja esikatseluun.
