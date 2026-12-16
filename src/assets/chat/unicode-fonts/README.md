# Chat Unicode font supplements

These regular WOFF2 subsets supplement the existing chat font stack. The local
Arial and Sangam faces retain priority. The web fonts follow the existing
preferred faces and precede the generic fallback. The generated stylesheet lists
the actual character map of each subset and lets the browser load individual
files as needed. Ordinary Latin, Chinese, punctuation and Emoji continue to use
the existing stack. Vite emits each subset as a same-origin, fingerprinted asset.
AionHome's static route can revalidate the cached font bytes using the existing
ETag policy.

## Fonts and coverage

| Subset | Source version | Coverage | Bytes |
| --- | --- | --- | ---: |
| Phonetics | [Noto Sans 2.015][sans] | Extended Latin, IPA, modifier letters, Greek, combining marks and their bases | 82,244 |
| Arabic | [DejaVu Sans 2.37][dejavu] | Arabic ranges and combining marks, including the Waw and inverted breve combination | 20,508 |
| Symbols | [DejaVu Sans 2.37][dejavu] | Arrows, math, geometric shapes, dingbats and musical symbols | 58,856 |
| Yi | [Nuosu SIL 2.300][yi] | Yi syllables and radicals | 71,928 |
| Vedic | [Noto Sans Devanagari 2.007][deva] | Devanagari and Vedic extensions, including the space used as a combining base | 50,148 |
| Thai | [Noto Sans Thai 2.002][thai] | Thai block | 10,080 |
| Tibetan | [Noto Serif Tibetan 2.103][tibetan] | Tibetan punctuation and signs | 11,532 |
| Odia | [Noto Sans Oriya 2.007][odia] | Odia block | 40,460 |
| Gurmukhi | [Noto Sans Gurmukhi 2.004][gurmukhi] | Gurmukhi block | 11,504 |

The total is 357,260 bytes. The [licenses](./licenses) directory contains the
upstream copyright notices and full license texts. Noto and Nuosu SIL are under
the SIL Open Font License 1.1. DejaVu Sans carries the applicable Bitstream Vera
and Arev terms. Each renamed subset also carries its full license in OpenType
name ID 13 and retains the upstream copyright and version records.

## Regenerate the subsets

Download the linked regular TTFs to a temporary directory using the filenames
below. The Noto and Nuosu files are versioned binaries from Google Fonts. Extract
`package/ttf/DejaVuSans.ttf` from the linked DejaVu archive as `dejavu-sans.ttf`.

```text
5be701a9511117e73603bdab95947feef4f18bd1851dbddc30659370b26c69f1  noto-sans.ttf
7da195a74c55bef988d0d48f9508bd5d849425c1770dba5d7bfc6ce9ed848954  dejavu-sans.ttf
fd39083907e767636d1865fa86c51a5a1982eeba7c27ef175747c31a2df89aef  nuosu-sil.ttf
1ec0511798a17f5a137aa83671fded50120f79cecafa7189ad76cc55803bc4ee  noto-sans-devanagari.ttf
6c5e4ca047263ed8f07b174be2f7c396d245504ce0f77adc1d26b0978bc95426  noto-sans-thai.ttf
f94e3bde2a13ec085793d1ff2d97f8dd58960df0aeb92c65afad276fa4a57c15  noto-serif-tibetan.ttf
2594200ddd1e5fb89780c0054652d45fe0cac44ce153e6ca5a4a25cb673fcff4  noto-sans-oriya.ttf
19fc828daafcbccb8a72856a9445e0d6f03c04ec9984b4255b45e7b1ee5ac01b  noto-sans-gurmukhi.ttf
```

Use Python with FontTools 4.69.1 and Brotli 1.2.1 and Node with Unicode 17.0
(Node 24.19.0 for this build).

```sh
python -m pip install 'fonttools[woff]==4.69.1' 'brotli==1.2.1'
python scripts/build-chat-fonts.py /path/to/source-fonts
```

The script preserves OpenType layout features and font hinting, keeps the
required combining bases, and removes non-ASCII Emoji code points from the
supplements. It writes `fonts.css` from the resulting character maps and prints
the output sizes and hashes. Run the [Unicode browser smoke test][smoke] after
regenerating. It verifies the full sample set, real chat surfaces and production
font requests when a built preview is supplied. Set `CHAT_PR65_ORIGIN` to the
local Vite dev origin and `CHAT_UNICODE_PRODUCTION_ORIGIN` to the built preview
origin. The test accepts the Playwright module and Chromium executable as
optional positional arguments.

[sans]: https://fonts.gstatic.com/s/notosans/v42/o-0mIpQlx3QUlC5A4PNB6Ryti20_6n1iPHjcz6L1SoM-jCpoiyD9A99d.ttf
[dejavu]: https://registry.npmjs.org/dejavu-fonts-ttf/-/dejavu-fonts-ttf-2.37.3.tgz
[yi]: https://fonts.gstatic.com/s/nuosusil/v12/8vIK7wM3wmRn_kc4uAjeFA.ttf
[deva]: https://fonts.gstatic.com/s/notosansdevanagari/v33/TuGoUUFzXI5FBtUq5a8bjKYTZjtRU6Sgv3NaV_SNmI0b8QQCQmHn6B2OHjbL_08AlXQly-A.ttf
[thai]: https://fonts.gstatic.com/s/notosansthai/v29/iJWnBXeUZi_OHPqn4wq6hQ2_hbJ1xyN9wd43SofNWcd1MKVQt_So_9CdU5RtpzE.ttf
[tibetan]: https://fonts.gstatic.com/s/notoseriftibetan/v24/gokGH7nwAEdtF9N45n0Vaz7O-pk0wsvxHeDXMfqguoCmIrYcPS4.ttf
[odia]: https://fonts.gstatic.com/s/notosansoriya/v35/AYCppXfzfccDCstK_hrjDyADv5e9748vhj3CJBLHIARtgD6TJQS0dJT5Ivj0f6_c.ttf
[gurmukhi]: https://fonts.gstatic.com/s/notosansgurmukhi/v29/w8g9H3EvQP81sInb43inmyN9zZ7hb7ATbSWo4q8dJ74a3cVrYFQ_bogT0-gPeG1Oenbx.ttf
[smoke]: ../../../../tests/browser/chat-unicode-smoke.cjs
