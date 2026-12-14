# Mpango: Kupokea Mzigo (GRN) ndani ya Inventory

## Lengo
Skrini moja rasmi ya kupokea mzigo kutoka kwa msambazaji bila Purchase Order, inayoongeza stoo, kurekodi deni au malipo, na kuingia kwenye leja. Hakuna mfumo wa pili: fomu ya manunuzi iliyopo inaboreshwa na kuhamishwa, haijengwi upya.

## Kilichopo sasa (nimekikagua)
- Fomu "New Supplier Purchase" iko Finance. Tayari ina: mistari mingi kwa vocha moja, kununua kwa kreti/katoni na kubadilisha kuwa vipande, namba ya ankara (hiari), malipo ya taslimu/benki au deni la msambazaji, na kisanduku cha "Update selling price".
- Wasambazaji na malipo yao yapo (Suppliers & Bills).
- Stoo ya maduka inahesabiwa kutoka kwenye mistari ya manunuzi; leja inaandika Stoo dhidi ya Taslimu/Benki/Deni la msambazaji.
- Kinachokosekana: tarehe ya ankara, VAT, ulinganisho wa jumla ya ankara, kuzuia ankara iliyorudiwa, rasimu, kubatilisha (reversal), kuongeza bidhaa mpya papo hapo, idhini ya kubadilisha bei, na historia ya bei ya kununua.

## Mahali kwenye programu
- Inventory inapata kichupo kipya: **Wasambazaji na Mizigo (GRN)** chenye sehemu tatu: Pokea Mzigo, Mizigo Iliyopokelewa, Wasambazaji.
- Kichupo cha manunuzi cha Finance kinabaki kama kiungo kinachofungua skrini hiyo hiyo. Malipo ya madeni yanabaki Finance → Suppliers & Bills.

## Hatua za ujenzi

### Hatua 1 — Msingi wa GRN na skrini ya kupokea
1. Kichwa cha ankara: msambazaji (aliyehifadhiwa au mpya), namba ya ankara, tarehe ya ankara, tarehe ya kupokea, njia ya malipo (taslimu / benki / deni + siku za deni), maelezo.
2. Mistari: tafuta kwa jina au scan barcode; idadi kwa pakiti au vipande; bei ya pakiti au ya kipande; mfumo unaonyesha vipande vinavyoingia stoo, gharama ya kipande, na gharama ya mwisho iliyonunuliwa ili kuona tofauti.
3. Ongeza bidhaa mpya papo hapo (jina, bei ya kuuza, sehemu ya POS, pakiti) bila kuondoka kwenye skrini; inaanza na stoo sifuri.
4. Rasimu: hifadhi bila kugusa stoo wala fedha; endelea baadaye, hata kwenye kifaa kingine.
5. Kuposti: stoo inaongezeka, taslimu/benki inapungua mara moja au deni la msambazaji linaundwa, kisha GRN inafungwa.

### Hatua 2 — Udhibiti
6. Ulinganisho: mtumiaji anaandika jumla iliyo kwenye ankara ya msambazaji; ikitofautiana na jumla ya mistari, kuposti kunazuiwa hadi msimamizi/mmiliki aweke PIN na sababu. Tofauti inahifadhiwa kwenye GRN.
7. Ankara iliyorudiwa: msambazaji yule yule + namba ile ile ya ankara hairuhusiwi (rasimu na zilizopostiwa).
8. GRN iliyopostiwa haihaririwi. Kosa linarekebishwa kwa **Batilisha** (PIN ya msimamizi + sababu): mistari kinyume inaandikwa, stoo na fedha/deni vinarudi, na GRN asili inabaki kwenye historia. Kubatilisha kunakataliwa ikiwa stoo iliyobaki ni ndogo kuliko mzigo huo au deni limeshalipwa.
9. Bei ya kuuza: kisanduku cha "Update selling price" kinabaki (kimewashwa). Msimamizi/mmiliki hubadilisha moja kwa moja; mtumishi mwingine huweka pendekezo linalosubiri idhini, bei ya zamani inaendelea hadi ikubaliwe. Tahadhari inaonekana bei ikiwa chini ya lengo la faida lililowekwa na mmiliki.

### Hatua 3 — Leja, ripoti na lugha
10. Leja: Dr Stoo, Cr Taslimu/Benki au Deni la msambazaji. Duka likiwa na VRN, VAT ya ankara inaandikwa Dr VAT ya Manunuzi; bila VRN, VAT inabaki ndani ya gharama ya bidhaa. Kubatilisha kunaandika maingizo kinyume.
11. Orodha ya Mizigo Iliyopokelewa: tafuta kwa msambazaji/ankara/tarehe, chuja kwa hali (Rasimu, Imepostiwa, Imebatilishwa), kurasa 10/20/50, fungua kuona mistari, chapisha GRN, pakua Excel.
12. Historia ya bei ya kununua kwa kila bidhaa (tarehe, msambazaji, bei ya kipande).
13. Kiswahili, Kiingereza na Kifaransa; mpangilio wa simu (kadi) na kompyuta (jedwali).

## Sheria zinazolindwa
- Bila intaneti: GRN inapata utambulisho wa kipekee kifaa kinapoiunda, hivyo kutuma tena hakuundi nakala.
- Stoo inaendelea kuhesabiwa kutoka kwenye mistari isiyofutwa; hakuna salio linaloandikwa juu ya jingine.
- Manunuzi ya zamani yanabaki kama yalivyo na yanaonekana kwenye orodha mpya.
- Hakuna kinachobadilika kwa POS, jiko, zamu au malipo ya wasambazaji.

## Maelezo ya kiufundi
- Collection mpya `goodsReceipts` (kichwa cha GRN): `id` (UUID, = `voucher_id`), `store_id`, `vendor_id`, `supplier`, `invoice_no`, `invoice_date`, `received_at`, `status` (draft/posted/reversed), `lines` za rasimu, `invoice_total`, `vat_amount`, `variance`, `override_by`, `override_reason`, `reversed_by`, `reversal_reason`, `created_by`, `updated_at`. Hazifutwi; hali + `updated_at` kwa ajili ya kuunganisha vifaa (kama `openBills`). Iongezwe kwenye `snapshot-scope` (orodha ya staff na `UPLOAD_ORDER` baada ya `vendors`) na ukaguzi wa `snapshot-safety`.
- Moduli mpya `src/lib/grn.ts` (sheria safi + majaribio): jumla ya mistari, ulinganisho, ufunguo wa ankara iliyorudiwa (`vendor_id|supplier` + `invoice_no` iliyosafishwa), ukaguzi wa kubatilisha, mgawanyo wa VAT.
- `recordPurchaseVoucher` inapanuliwa (si kazi mpya ya pili): inapokea `voucher_id`, tarehe, VAT; inakataa `voucher_id` iliyokwisha postiwa. `postGoodsReceipt`, `saveGoodsReceiptDraft`, `reverseGoodsReceipt` kwenye store; `staff-rules` kwa PIN na ruhusa.
- Kubatilisha kwa maduka: mistari ya `Purchase` yenye `qty` na `total_cost` hasi na `reversal_of` (inafaa `retailStockMap`). Kwa hospitality (malighafi na batch za bidhaa za kuuza) hatua ya kwanza ya ujenzi ni kusoma `rawStockMovements` na batch za resale ili kubatilisha kwa mistari kinyume bila kuhariri mistari iliyopo.
- `accounting.ts`: akaunti mpya `1300` VAT ya Manunuzi; `buildLedger` inagawa VAT kutoka kwenye kichwa cha GRN pale `vrn_number` ipo; Journal na Books zinaendelea kutumia `buildLedger` moja.
- Pendekezo la bei: sehemu `pending_price` kwenye mstari wa GRN, idhini inaandika `products.price` kwa kubadilisha safu nzima (si mutation).
- UI: `src/components/grn/` (fomu, orodha, dialogi ya PIN), kichupo `tab=receive` kwenye `src/routes/inventory.tsx`; fomu ya `Procurement` ya `finance.tsx` inahamishwa huko na Finance inabaki na kiungo.
- Majaribio: ankara iliyorudiwa, tofauti ya jumla inahitaji idhini, kuposti mara mbili hakuongezi stoo mara mbili, kubatilisha kunarudisha stoo/fedha/deni, VAT na bila VRN, hesabu ya pakiti. Kisha ukaguzi wa kivinjari kwa simu na kompyuta.

## Mawazo ya hiari (hayamo kwenye mpango)
- Picha ya ankara iliyoambatishwa kwenye GRN.
- Tarehe ya kuisha muda (expiry) na namba ya batch kwa kila mstari.
- Kupokea mzigo pungufu na kurekodi bidhaa zilizoharibika wakati wa kupokea.
