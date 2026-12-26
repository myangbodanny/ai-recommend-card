# 디자인 기준 (AI 추천 성적표)

목표: 처음 5초 안에 "우리 브랜드가 AI에서 몇 %로 추천되는지, 어디서 약한지"가 보이게 한다. 기본 템플릿처럼 보이지 않게, 숫자와 판정이 위계의 맨 위에 오게 한다.

## 1. 레퍼런스와 가져올 것

| # | 레퍼런스 | 무엇이 잘 되나 | 우리가 가져온 것 |
|---|---|---|---|
| 1 | **Google PageSpeed Insights** (리포트 상단 점수 + 색 구간 + 할 일 목록) | 맨 위 한 숫자로 결론, 90/50 구간 색으로 판정, 아래로 "개선 기회" | 상단 결론 문장 + stat 4칸, 상태 pill(✓/!/✕)은 색과 글자를 같이, 할 일은 근거 숫자와 함께. PSI의 약점(아래쪽이 수십 줄로 길어짐)은 피함 → 질문 목록은 5개만 펼치고 나머지는 접음 |
| 2 | **AI 가시성 추적 도구들** (Peec AI, Profound, Otterly.AI, Ahrefs Brand Radar, Semrush AI Toolkit) | 모델별 언급률, 경쟁사 share of voice, 인용 출처, 프롬프트 단위 추적이 공통 기능 | 정보 구조를 이 시장의 표준(AI별 → 질문별 → 출처별 → 경쟁사)에 맞춤. 유료 대시보드와 달리 가입 없이 첫 화면에서 실제 예시 결과를 보여 줌 |
| 3 | **Spotify Wrapped 공유 카드** | 개인 데이터 한 줄 + 큰 숫자 + 강한 색 → 바로 공유 | 1200×630 공유 이미지(브랜드명, 결론 문장, AI별 막대, 출처 표기). 맞대결은 VS 카드 |
| 4 | **토스 제품 원칙** (Casual Concept, Simple Policy, TDS) | 전문 용어 대신 일상어, 기능 추가보다 단순함, 디자인 시스템 일관성 | 문장형 판정("Gemini에선 31% 추천받지만 ChatGPT에선 9%에 그쳐요"), 한국어 조사 처리, 화면당 핵심 행동 1개(파란 버튼), 토큰 외 값 금지 |
| 5 | **Linear / Vercel 대시보드 류** | 회색 바탕 위 흰 카드, 얇은 선, 절제된 그림자, 다크모드가 1급 | 카드·선·그림자 토큰, 다크모드에서는 그림자 대신 면 색 차이 |

출처: [PageSpeed Insights 소개](https://developers.google.com/speed/docs/insights/v5/about), [What's new in PSI](https://web.dev/whats-new-pagespeed-insights), [Backlinko: LLM tracking tools](https://backlinko.com/llm-tracking-tools), [Clearscope: AI search visibility tools](https://www.clearscope.io/blog/Best-AI-Search-Visibility-Tools-for-2026), [Spotify 2025 Wrapped UX](https://newsroom.spotify.com/2025-wrapped-user-experience/), [토스 제품 원칙](https://toss.im/tossfeed/article/tossproductprinciples), [토스는 왜 단순함에 집착할까](https://toss.im/tossfeed/article/importance-simplicity). 경쟁 도구 화면은 직접 가입해 보지 않았고 리뷰 글 기준이다.

## 2. 디자인 토큰 (`public/style.css` `:root`)

| 분류 | 토큰 | 값 |
|---|---|---|
| 글꼴 | `--font` | 시스템 글꼴(Apple SD Gothic Neo / Pretendard / Malgun Gothic …), 외부 폰트 없음 |
| 타이포 | `--fs-xs/s/m/l/xl/2xl` | 12 / 13 / 15 / 17 / 20 / 26px |
| | `--fs-3xl`, `--fs-hero` | clamp(26–38px), clamp(32–56px) |
| 간격 | `--sp-1…7` | 4 / 8 / 12 / 16 / 24 / 32 / 48px (4px 그리드) |
| 반경 | `--r-s/m/l/pill` | 8 / 12 / 18 / 999px |
| 그림자 | `--shadow` | 라이트 2겹 아주 옅게, 다크 none |
| 면·글자 | `--bg --surface --surface-2 --ink --ink-2 --muted --line` | 라이트/다크 두 벌 |
| 시리즈 | `--s1 --s2 --s3` | #257de0 → #f47230 → #00b894 (우리 브랜드는 항상 s1, 경쟁사 s2) |
| 상태 | `--good --warn --crit --info` (+`-bg`) | 시리즈에는 쓰지 않음. pill은 아이콘+글자 |

규칙: 컴포넌트에는 토큰만 쓴다. 숫자는 `tabular-nums`, 오른쪽 정렬. 한글 줄바꿈은 `word-break: keep-all`.

## 3. 상태·접근성

- 빈 상태: "아직 측정된 질문이 없어요" 등 이유 + 다음 행동. 로딩: 스켈레톤. 오류·한도: 원인 문장 + "예시 데이터로 보기".
- 포커스: `:focus-visible` 3px 파란 외곽선. 건너뛰기 링크. 차트 SVG는 `role="img"` + 최근 순위 요약 `aria-label`, 막대는 수치 텍스트 병기.
- 대비: 본문 `--ink` on `--surface` 15:1 이상, `--muted`는 4.5:1 이상으로 맞춤. 상태는 색만으로 전달하지 않음.
- 애니메이션: 막대 늘어나기 1회, 카드 hover 2px. `prefers-reduced-motion`이면 끔.

## 4. 스크린샷 검토에서 고친 것 (2026-12-27)

| 화면 | 문제 | 수정 |
|---|---|---|
| 홈 미리보기·AI별 성적 | 모델명·가중치가 2줄로 꺾임 | 이름 칸 168px, 보조 줄은 한 줄 말줄임 |
| 홈 기능 카드 | 이모지 아이콘이 템플릿 느낌 | 선 아이콘(SVG) + 연한 파랑 타일 |
| 맞대결 순위 흐름 | 반폭 카드에서 축 글자가 7~8px로 작아짐 | 차트 폭 옵션(width 520), 글자 12/13px |
| 주간 변동 레이스 | 전폭에서 차트가 지나치게 큼 | width 960, height 300 |
| 성적표 순위 흐름 | 회색 맥락선이 척도를 끌어내려 주인공 선이 납작 | 강조 브랜드 기준 척도, 범위 밖 맥락선 생략 |
| 성적표 질문 목록 | 9개가 모두 펼쳐져 화면이 길어짐 | 상위 5개만, 나머지 "질문 N개 더 보기" |
| 모바일 표 | "비교" 링크가 세로로 쪼개짐, 차트 글자 극소 | 링크 nowrap, 차트 최소폭 560px + 가로 스크롤 |
| 버튼 | ⚔️ 이모지 | "모모스커피와 맞대결 →" 텍스트 |
| 카드 그리드 | 두 번째 카드만 위 여백이 생겨 어긋남 | 그리드 안 카드 margin 0 |

### 2차 (코디네이터 홈 검토 반영)

| 문제 | 수정 |
|---|---|
| 홈 예시 카드에서 "가중치 …"가 말줄임으로 잘림 | 홈 카드는 서비스명 + 가중치 두 줄(모델명은 성적표에서만), 성적표는 모델명·가중치를 각각 한 줄 |
| 카드 제목 마지막 단어 하나만 다음 줄로 떨어짐 | 제목 전체에 `text-wrap: balance` |
| 막대가 모두 같은 파랑이라 1위가 안 튐 | 홈 카드는 최고값만 진한 파랑+파란 수치, 나머지 연한 파랑 |
| 히어로가 일반 SaaS 느낌 | 실제 측정 규모를 히어로에 크게: AI 서비스 6곳 · 매주 묻는 질문 약 2,900개 · 업종 622개 (Source: GenRank.com, 질문 수는 최상위 업종 합계라 "약") |
| 모바일 차트 글자 극소 / 날짜 라벨 겹침 | 차트를 화면 폭에 맞춰 그림(최소 340), x축 라벨 최소 간격 44px |
| 모바일 AI별 줄이 3줄로 길어짐 | 모바일에선 모델명·가중치를 이름 옆 한 줄로 |
| 예시(sample) 모드에서 순위 흐름·주간 변동이 비어 있음 | 가상 데이터에 업종/브랜드 순위 이력 추가, 주간 변동은 예시 업종 2개로 |
| 오류·없음 화면이 빨간 글자 한 줄 + 의미 없는 "다시 시도" | 상태 카드(아이콘·제목·설명), 404는 다시 시도 대신 예시 브랜드 + 다른 이름 검색창, 한도 초과는 "샘플 데이터로 둘러보기" 우선 |
| 링크 미리보기 이미지 없음 | `public/og.png` 1200×630 (실수치 없는 예시 막대, 출처 표기), 원본 `scripts/og.html` |
