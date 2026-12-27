# AI 추천 성적표

> **데모: https://ai-recommend-card.vercel.app** · 데이터: GenRank.com

**ChatGPT·Gemini·Claude·Google AI·네이버 AI는 우리 가게를 추천하고 있을까?**
브랜드 이름(또는 웹사이트)을 넣으면 [GenRank.com](https://www.genrank.com) 데이터로 AI별 추천 성적, 경쟁 구도, AI가 참고하는 사이트, 실제 AI 답변 원문을 한 화면에 보여 주고, 그 숫자에서 바로 나온 "오늘 할 일"을 알려 줍니다.

![리포트 화면 (스타벅스, 2026-12-20 주간판)](docs/screenshots/2-report.png)

## 무엇을 보여 주나

| 화면 | 쓰는 GenRank.com API | 보여 주는 것 |
|---|---|---|
| 한 줄 판정 + 핵심 숫자 | `/entities/{id}/overview`, `/categories/{key}/matrix` | 업종 순위·4주 추이, AI 답변 포함률, 추천해 준 AI 수, 바로 위 순위와의 점수 차 |
| AI별 성적 | `/categories/{key}/matrix?pin=` | AI 서비스마다 최근 4주 답변 수 중 우리 언급 수, 1위(또는 2위)와 나란히 |
| 오늘 할 일 | matrix + `/categories/{key}/citations` + overview | 가장 약한 AI가 이 업종에서 인용하는 사이트, 우리 답변에만 빠진 출처, 가장 약한 질문, 공식 사이트 인용 여부 |
| AI가 실제로 한 말 | overview `questions` + `/questions/{slug}/results` | 질문별·AI별 언급 칸, 답변 원문(우리 이름 강조), 그 답변이 꼽은 브랜드와 인용 링크 |
| 경쟁 구도 | `/categories/{key}/rankings`, overview `co_mentions` | 이번 주 순위와 지난주 대비 변동, 같은 답변에 함께 나온 브랜드 |
| AI가 참고하는 사이트 | `/categories/{key}/citations`, overview `sources` | 업종 전체 답변과 우리 언급 답변에서 각 사이트가 인용된 비율 비교 |
| 순위 흐름 | `/categories/{key}/history?entity=` | 최근 10~12주 업종 순위 선 그래프, 우리와 경쟁사 강조 |
| 경쟁사 맞대결 (`#/vs`) | overview ×2, matrix `pin=a&pin=b`, history, `/entities/{id}/history` | AI별 언급률 덤벨, 순위 흐름, 질문별 포함률, 한쪽에만 인용된 사이트, VS 공유 이미지 |
| 주간 변동 (`#/weekly`) | `/categories/{key}/rankings` ×5, history | 5개 업종에서 가장 많이 오르고 내린 브랜드, 업종별 순위 레이스 |
| 첫 화면 | `/categories` | 측정 규모(AI 6곳·질문 수·업종 수), 예시 브랜드 |

GenRank.com 데이터가 없으면 이 앱은 보여 줄 것이 없습니다. 판정 문장, 비율, 할 일은 모두 위 응답의 횟수에서 계산합니다.

## 바로 실행 (키 없이)

```bash
node --version   # 20 이상
npm start        # http://localhost:3000
```

의존성은 없습니다. 기본은 **샘플 데이터 모드**입니다. 가상의 브랜드(새봄치과, 카페 오월 등)로 만든 응답이고, 실제 API와 모양이 같습니다. 화면 상단에 "샘플 데이터" 띠가 표시됩니다.

## 데이터 모드 (`GENRANK_MODE`)

| 값 | 데이터 | API 호출 |
|---|---|---|
| `sample` (기본) | 내장 샘플(가상의 브랜드) | 0 |
| `fixtures` | `fixtures/`에 녹화해 둔 실제 응답 | 0 |
| `live` | GenRank.com API (`GENRANK_API_KEY` 필요) | 캐시에 없을 때만 |

실제 API는 `GENRANK_MODE=live`를 명시했을 때만 부릅니다. 개발과 테스트는 샘플이나 녹화 응답으로 합니다.

```bash
cp .env.example .env          # GENRANK_API_KEY=grk_... 입력
GENRANK_MODE=live GENRANK_RECORD=1 node scripts/live-check.mjs 스타벅스   # 약 7회 호출, fixtures/에 녹화
GENRANK_MODE=fixtures npm start                                           # 녹화본으로 화면 개발 (0회)
```

키는 서버(`lib/genrank.js`)에서만 씁니다. 브라우저는 `/api/*`만 부르고, 키는 응답에 담기지 않습니다(GenRank.com API는 CORS를 열지 않습니다).

## 호출 한도 지키기

GenRank.com 키에는 분·일·월 한도가 있습니다(참가 계정: 분당 30, 하루 1,000, 월 10,000. 일요일은 분당 10, 하루 100). 이 앱은 그 안에서만 움직입니다.

- **캐시**: 서버 메모리+디스크와 CDN(`s-maxage`). 평일 12시간, 새 주간판이 나오는 일·월요일은 2시간. 같은 브랜드를 다시 보면 API를 부르지 않습니다.
- **분당 제한**: 요일별 한도의 80%, 동시 3개. 429는 `Retry-After`를 따르고, 하루 한도 초과(`QUOTA_EXCEEDED`)면 자정까지 멈춥니다.
- **일일 차단선**: 요일별 하루 한도의 80%(평일 800, 일요일 80)와 월 잔여를 남은 날수로 나눈 값 중 작은 값. 넘으면 저장된 결과만 보여 주고, 새 조회 대신 "샘플 데이터로 둘러보기"를 안내합니다.
- 현재 사용량: `GET /api/status`.

예산표와 계산 근거는 [docs/RULES.md §7](docs/RULES.md#7-호출-한도-예산-2026-12-27-작성-실측-반영)에 있습니다.

## 배포 (Vercel Hobby, 무료)

| 항목 | 값 |
|---|---|
| Framework Preset | **Other** |
| Build Command | 비워 둠 (빌드 없음) |
| Output Directory | `public` (`vercel.json`에도 지정) |
| Install Command | 기본값 그대로 (의존성 없음) |
| Node.js Version | 20 이상 (기본값 OK) |
| 환경 변수 | `GENRANK_API_KEY` = 발급받은 키, `GENRANK_MODE` = `live` |

`api/*.js`는 서버리스 함수로 자동 배포됩니다. `GENRANK_MODE`를 넣지 않으면 샘플 데이터로 동작합니다.

## 구조

```
api/            Vercel 함수 (search, report, answers, featured, status, vs, weekly)
lib/genrank.js  GenRank.com API 클라이언트: 데이터 모드, 키 보관, 캐시(메모리+디스크), ETag, 재시도, 녹화
lib/limits.js   분당 제한(Limiter), 일·월 예산(Budget)
lib/handler.js  입력 검증, 방문자별 분당 제한, 오류 메시지
lib/mock.js     샘플 데이터 (API v2.13.1 응답 모양, 가상의 브랜드)
public/         화면 (HTML/CSS/JS, 외부 스크립트·폰트 없음)
public/insights.js  판정·비교·할 일 계산 (순수 함수, 테스트 대상)
public/js/charts.js 순위 흐름·덤벨·스파크라인 SVG (의존성 없음)
public/js/share.js  1200×630 공유 이미지 (canvas)
public/og.png       링크 미리보기 이미지 (scripts/og.html을 헤드리스 Chrome으로 찍음)
docs/DESIGN.md      디자인 레퍼런스·토큰·검토 기록
server.js       로컬 서버
scripts/shot.mjs    헤드리스 Chrome 스크린샷
scripts/live-check.mjs  최소 호출 실데이터 점검·녹화
scripts/warm.sh     평일 캐시 데우기 (예시 브랜드·맞대결·주간 변동)
test/           node --test
```

```bash
npm test
```

## 데이터 출처와 표기

- **출처: GenRank.com** (Source: GenRank.com). 순위, 점수, 언급·시도 횟수, 인용 출처는 GenRank.com API 값 그대로입니다.
- 비율(%), 판정 문장, 할 일은 이 앱이 그 값으로 계산한 것이며 GenRank.com의 공식 발표가 아닙니다. GenRank.com은 특정 브랜드를 보증하지 않습니다.
- 데이터 이용 조건: https://www.genrank.com/terms#data-license

GenRank.com 개발·영상 공모전 2027 개발 부문 출품작.

## 만든 방법

- AI 도구: Anthropic Claude Code로 기획 정리, 코드 작성, 테스트, 화면 디자인 검수, 문서 작성을 했습니다. 화면의 데이터는 AI가 만들지 않았고 모두 GenRank.com API에서 옵니다.
- 외부 코드: 배포되는 앱에는 외부 라이브러리가 없습니다(Node.js 내장 기능만 사용).
- 글꼴·아이콘: 기기 기본 글꼴만 씁니다. 아이콘, 차트, 공유 이미지는 직접 그렸습니다.

## License

MIT (코드). 데이터는 GenRank.com 이용약관을 따릅니다.
