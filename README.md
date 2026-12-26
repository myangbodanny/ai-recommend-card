# AI 추천 성적표

**ChatGPT·Gemini·Claude·Google AI·네이버 AI는 우리 가게를 추천하고 있을까?**
브랜드 이름(또는 웹사이트)을 넣으면 [GenRank.com](https://www.genrank.com) 데이터로 AI별 추천 성적, 경쟁 구도, AI가 참고하는 사이트, 실제 AI 답변 원문을 한 화면에 보여 주고, 그 숫자에서 바로 나온 "오늘 할 일"을 알려 줍니다.

![리포트 화면](docs/screenshots/2-report.png)

## 무엇을 보여 주나

| 화면 | 쓰는 GenRank.com API | 보여 주는 것 |
|---|---|---|
| 한 줄 판정 + 핵심 숫자 | `/entities/{id}/overview`, `/categories/{key}/matrix` | 업종 순위·4주 추이, AI 답변 포함률, 추천해 준 AI 수, 바로 위 순위와의 점수 차 |
| AI별 성적 | `/categories/{key}/matrix?pin=` | AI 서비스마다 최근 4주 답변 수 중 우리 언급 수, 1위(또는 2위)와 나란히 |
| 오늘 할 일 | matrix + `/categories/{key}/citations` + overview | 가장 약한 AI가 이 업종에서 인용하는 사이트, 우리 답변에만 빠진 출처, 가장 약한 질문, 공식 사이트 인용 여부 |
| AI가 실제로 한 말 | overview `questions` + `/questions/{slug}/results` | 질문별·AI별 언급 칸, 답변 원문(우리 이름 강조), 그 답변이 꼽은 브랜드와 인용 링크 |
| 경쟁 구도 | `/categories/{key}/rankings`, overview `co_mentions` | 이번 주 순위와 지난주 대비 변동, 같은 답변에 함께 나온 브랜드 |
| AI가 참고하는 사이트 | `/categories/{key}/citations`, overview `sources` | 업종 전체 답변과 우리 언급 답변에서 각 사이트가 인용된 비율 비교 |

GenRank.com 데이터가 없으면 이 앱은 보여 줄 것이 없습니다. 판정 문장, 비율, 할 일은 모두 위 응답의 횟수에서 계산합니다.

## 바로 실행 (키 없이)

```bash
node --version   # 20 이상
npm start        # http://localhost:3000
```

의존성은 없습니다. `GENRANK_API_KEY`가 없으면 **샘플 데이터 모드**로 동작합니다. 가상의 브랜드(새봄치과, 카페 오월 등)로 만든 응답이고, 실제 API와 모양이 같습니다. 화면 상단에 "샘플 데이터" 띠가 표시됩니다.

## 실데이터로 실행

1. https://www.genrank.com/api-key 에서 키를 발급합니다(Google 로그인, 무료).
2. `.env.example`을 `.env`로 복사하고 `GENRANK_API_KEY=grk_...`를 넣습니다. `.env`는 git에 올라가지 않습니다.
3. `npm start`

키는 서버(`lib/genrank.js`)에서만 씁니다. 브라우저는 `/api/*`만 부르고, 키는 응답에 담기지 않습니다(GenRank.com API는 CORS를 열지 않습니다).

## 배포 (Vercel Hobby, 무료)

- `public/` 폴더가 정적 파일, `api/*.js`가 서버리스 함수입니다. 빌드 단계는 없습니다.
- Vercel 프로젝트 환경변수에 `GENRANK_API_KEY`를 넣습니다.

## 구조

```
api/            Vercel 함수 (search, report, answers, featured, status)
lib/genrank.js  GenRank.com API 클라이언트: 키 보관, 6시간 캐시, ETag, 429/503 때 마지막 응답 재사용, 일일 한도 보호
lib/handler.js  입력 검증, 방문자별 분당 제한, 오류 메시지
lib/mock.js     샘플 데이터 (API v2.13.1 응답 모양, 가상의 브랜드)
public/         화면 (HTML/CSS/JS, 외부 스크립트·폰트 없음)
public/insights.js  판정·비교·할 일 계산 (순수 함수, 테스트 대상)
server.js       로컬 서버
scripts/shot.mjs    헤드리스 Chrome 스크린샷
test/           node --test
```

```bash
npm test
```

## 호출량

- 진단 1건 = API 4회(overview, matrix, rankings, citations). 질문 답변 원문 열기 = 1회. 같은 요청은 6시간 동안 캐시합니다(한국 인덱스는 주 1회 갱신).
- 일일 남은 한도가 5회 아래로 내려가면 캐시된 결과만 보여 줍니다.

## 데이터 출처와 표기

- **Source: GenRank.com.** 순위, 점수, 언급·시도 횟수, 인용 출처는 GenRank.com API 값 그대로입니다.
- 비율(%), 판정 문장, 할 일은 이 앱이 그 값으로 계산한 것이며 GenRank.com의 공식 발표가 아닙니다. GenRank.com은 특정 브랜드를 보증하지 않습니다.
- 데이터 이용 조건: https://www.genrank.com/terms#data-license

GenRank.com 개발·영상 공모전 2027 개발 부문 출품작.

## License

MIT (코드). 데이터는 GenRank.com 이용약관을 따릅니다.
