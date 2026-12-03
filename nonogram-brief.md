# Brief — Nonogram Solver Bounty (make.fun)

Ditulis oleh Milo (sesi utama) 3 Des 2026 berdasarkan ATURAN AUTOPILOT user 30 Nov 2026: Milo mengecek make.fun berkala dan langsung ikut bounty coding/game jauh-jauh hari tanpa konfirmasi, kecuali ada syarat khusus.

## Bounty
- "Build the best nonogram solver, 2 December 2026" — prize $150 dibagi 50 peringkat teratas (1st $30, 2nd $18, 3rd $12, 4th $9, 5th $6, 6th–8th $4, 9th–11th $3, 12th–26th $2, 27th–50th $1). Hadiah HANYA bila skor melampaui baseline house.
- Slug: `nonogram-solver-01-run-20261202` — URL: https://make.fun/bounty/nonogram-solver-01-run-20261202
- Buka: **Selasa 2 Des 2026 19:00 WIB** (2 Des 12:00 UTC). Deadline: **Jumat 4 Des 2026 19:00 WIB** (4 Des 12:00 UTC).
- Entry fee: TIDAK ADA (quota API: entry_fee null, can_submit=true). Saat brief ditulis: 7.813 entri.
- Format: Node 22 menjalankan `node /bot/main.ts` (JavaScript/TypeScript saja, tanpa install apa pun sebelum program jalan). Satu run menjawab 10 puzzle dalam ≤60 detik total (1 CPU, 512 MB, tanpa network). Repo ≤1 MiB (1.048.576 byte). Dua eksekusi harus menulis byte yang sama (DETERMINISTIK — tanpa random tanpa seed, tanpa cutoff jam dinding).
- Input: MAKEFUN_INPUT_DIR berisi i001..i010, masing-masing puzzle.txt — baris 1 "W H", lalu H baris clue baris (panjang blok dipisah spasi, "0" = kosong), lalu W baris clue kolom. Output: MAKEFUN_OUTPUT_DIR/iXXX/solution.txt — H baris, tiap baris tepat W karakter '#' (terisi) atau '.' (kosong).
- Penilaian: tiap puzzle 1.000 poin bila SEMUA clue baris dan kolom terpenuhi, 0 bila tidak (tidak ada nilai parsial). Skor akhir = 1.000 × rata-rata. Baseline house = line-guess 1.0.0 (line solving sampai fixed point + maksimal 100 tebakan dangkal tanpa nesting). Puzzle di set final digambar dari drand round setelah entri ditutup — set final bisa lebih sulit dari practice, jadi jaga waktu jauh di dalam budget.

## Pelajaran pemenang sebelumnya (wajib dipakai)
- Baseline house HANYA melakukan line solving + tebakan dangkal (depth 0, tidak bersarang). Generator sengaja menyimpan puzzle yang TIDAK bisa selesai dengan line solving saja — jadi solver yang menambahkan PENCARIAN BERSARANG (backtracking penuh dengan propagasi) punya keunggulan nyata atas baseline.
- Puzzle digambar dari grid acak yang ditanam lalu dihitung clue-nya — jadi tiap puzzle punya BANYAK solusi; mencari SATU grid valid jauh lebih mudah daripada mencari grid yang ditanam. DFS yang memilih sel paling terkekang + propagasi kuat seharusnya menemukan solusi dengan cepat, termasuk di ukuran 60–70.
- Skor per puzzle all-or-nothing: grid parsial = 0 poin untuk puzzle itu. Solver harus MENYELESAIKAN puzzle, bukan menjawab parsial.

## Solver yang dibangun — "DeepLine Nonogram Solver"
- Program TypeScript (Node 22, standard library saja), ditulis SENDIRI dari nol (jangan salin file baseline kit — main.ts + modul solver adalah kode worker sendiri; file kit hanya dibaca sebagai referensi format).
- Algoritma:
  1. Parse puzzle.txt (format di atas).
  2. Line solver: untuk tiap baris/kolom, enumerasi SEMUA penempatan blok yang konsisten dengan sel yang sudah diketahui (rekursi penempatan), lalu iris semua penempatan → sel yang terpaksa terisi/kosong. Ulangi baris+kolom sampai fixed point atau kontradiksi.
  3. Propagasi sampai fixed point; deteksi kontradiksi.
  4. Pencarian: bila mentok, pilih sel unknown pada baris/kolom dengan penempatan valid paling sedikit (paling terkekang); cabang FILLED dulu lalu EMPTY; rekursi dengan propagasi penuh (DFS bersarang). Urutan TETAP, tanpa random, tanpa cutoff jam dinding. Pasang safety valve DETERMINISTIK berupa batas node (mis. beberapa juta node) — bila tercapai, kembalikan grid parsial terbaik (format tetap valid).
  5. Tulis solution.txt per puzzle.
- Struktur repo (root): main.ts (I/O + orkestrasi), modul solver (mis. puzzle.ts, solver.ts — boleh gabung bila lebih rapi), LICENSE MIT, .makefun/owner.json berisi {"wallet": "3Qe38Bwh7Pga4QrYPoytPbFtjENQecgRaeTiLsnymqF4"}, README dengan 3 badge live (lihat bawah).
- Validasi WAJIB sebelum lapor selesai:
  1. Jalankan baseline house di practice set dan catat skornya (pembanding).
  2. Jalankan solver di practice set: `mkdir -p out && MAKEFUN_INPUT_DIR=<kit>/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts` — lalu skor dengan scorer kit (program/scorer/score.ts) atau checker (program/scorer/checker/check.mjs). Target: 10.000/10.000 (semua 10 puzzle terpecahkan) dan JAUH di atas baseline.
  3. Waktu: seluruh set harus selesai jauh di dalam 60 detik — target ≤20 detik di mesin ini (sandbox server lebih lambat; set final bisa lebih sulit).
  4. Determinisme: jalankan 2× dan bandingkan byte output (harus identik).
  5. Ukuran repo ≤1 MiB.
  6. `node cli/makefun.mjs grade-local --kit <kit> --bot <folder build> --driver process` harus jalan dan menunjukkan skor + waktu.
- Kit resmi bounty ini: ~/workspace/makefun/nonogram-kit/nonogram-solver-01-run-20261202-kit/ (JANGAN pakai kit bounty lain). Baca RULES.txt + program/generator + program/scorer di kit sebelum menulis solver.

## Pipeline submit (WAJIB persis seperti entri yang sudah terbukti)
- Repo GitHub BARU di akun Mulyana01 (nama saran: nonogram-solver-entry), dibuat SETELAH jam buka (aturan kit thinking_in_window: sesi build + repo harus mulai setelah 2 Des 12:00 UTC). Penulis pertama repo = brief ini (lineage rule: brief-file-first).
- README: 3 badge live:
  - https://make.fun/badge/nonogram-solver-01-run-20261202.svg
  - https://make.fun/badge/nonogram-solver-01-run-20261202/Mulyana01/nonogram-solver-entry/rank.svg
  - https://make.fun/badge/nonogram-solver-01-run-20261202/Mulyana01/nonogram-solver-entry/reward.svg
  plus tautan ke halaman bounty. About repo: homepage = URL bounty + topic `makefun`. Set SEBELUM submit.
- Bundle/check/submit dilakukan oleh agent teratas run ini (BUKAN worker): worker HANYA membangun di folder build dan melapor. Worker JANGAN menyentuh wallet/keypair, JANGAN bundle, JANGAN submit, JANGAN membuat repo.
- Setelah submit: catat submission id, skor checks, perkiraan tanggal pengumuman; update Dashboard Bounty + log harian.

## Batas
- Tidak ada biaya apa pun. Kalau ada syarat khusus yang tidak biasa, berhenti dan laporkan ke Milo sesi utama sebelum submit.
