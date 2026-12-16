# 도깨비 대왕 (200F, iron_giant) 원본 입력 폴더

`tools/build_boss.py dokkaebi` 입력 (검은 배경, docs/ART_PROMPT.md 규칙):
- dokkaebi_idle.png — 대기 1장
- dokkaebi_attack_seq.png — 공격 6프레임
- dokkaebi_guard_seq.png — 방어 6프레임
- dokkaebi_hit_seq.png — 피격 6프레임
- dokkaebi_ko_seq.png — KO 6프레임

시퀀스 시트는 toad와 같은 규격(제목·번호 라벨 포함 가능, 빌드 스크립트의 crop/centers 조정).
출력: assets/sprites/boss_dokkaebi.png (224칸, 7열×2행) + manifest "boss_dokkaebi".
