# Petgyebu API 명세 (앱 연동용)

> 원본 계약은 백엔드 저장소 `docs/00-renewal-development-guide.md` §8이다. 이 파일은 2026-10-17에 내보낸 사본이고, insights 절은 2026-10-28에 백엔드 develop `52aa2b0`에서, 과거 월 예산·카테고리 목표 절은 2026-10-29에 백엔드 develop `76f6a4d`에서 추가했다. Apple 로그인·탈퇴는 2026-11-30에 백엔드 develop `bba4cd0`에서, 심사용 `demo` 로그인은 2026-12-01에 백엔드 develop `3879a66`에서 반영했다. API가 바뀌면 백엔드 문서를 먼저 고치고 이 파일을 다시 내보낸다.

## 공통 규칙

19개 API(14개 고유 경로)가 모두 구현되어 있습니다. 접두사는 `/api/v1`이고, 기준 문서는 `docs/00-renewal-development-guide.md` §8과 `develop` 브랜치 컨트롤러 코드입니다.

### Base URL

| 환경 | Base URL | 비고 |
| --- | --- | --- |
| 로컬(iOS 시뮬레이터) | `http://localhost:8080/api/v1` | `./gradlew bootTestRun`으로 실행. 서버 포트 설정이 없어 Spring Boot 기본값 8080 |
| 로컬(Android 에뮬레이터) | `http://10.0.2.2:8080/api/v1` | 에뮬레이터에서 호스트 PC를 가리키는 주소 |
| 로컬(실제 기기) | `http://<PC의 LAN IP>:8080/api/v1` | 같은 Wi-Fi에 연결 |
| 스테이징·운영 | 미정 | Cloud Run 배포 후 확정 |

`bootTestRun`은 가짜 소셜 검증기를 씁니다. `credential: "ok:<아무 ID>"`로 로그인할 수 있어 실제 카카오·구글·Apple 키 없이 앱을 연동해 볼 수 있습니다. 아래 경로는 모두 Base URL 뒤에 붙입니다.

| 항목 | 규칙 |
| --- | --- |
| 인증 | `Authorization: Bearer <accessToken>`. 로그인·갱신·로그아웃 3개 경로는 이 헤더를 무시하므로 만료된 토큰으로도 호출할 수 있습니다 |
| 본문 | `Content-Type: application/json`. 다른 타입은 415 |
| `{month}` | `YYYY-MM`. 2000-01부터 서울 기준 현재 월까지 허용, 미래 월은 400 |
| 월 경계 | `Asia/Seoul` 기준 `[월 1일, 다음 달 1일)` |
| 금액 | 원화 정수, 1 ~ 100,000,000 |
| 날짜 | `YYYY-MM-DD` |
| 성공 코드 | 지출 생성·묶음 생성 201(같은 `Idempotency-Key` 재시도는 200), 지출 삭제·로그아웃·탈퇴 204(본문 없음), 나머지 200 |

### 오류 응답 형식

```json
{
  "code": "INVALID_REQUEST",
  "message": "...",
  "fields": [{ "field": "amount", "message": "..." }]
}
```

`fields`는 입력 오류일 때만 포함됩니다.

### 앱 진입 순서

로그인(또는 토큰 갱신) 직후 `GET /home` 하나로 화면을 정합니다. 서버는 펫을 먼저, 그다음 서울 기준 현재 월 예산을 확인합니다.

1. `409 PET_REQUIRED`면 펫 선택 화면으로 갑니다. 펫과 예산이 모두 없을 때도 이 코드입니다.
2. `409 BUDGET_REQUIRED`면 예산 설정 화면으로 갑니다.
3. 200이면 홈으로 가며, 홈 화면은 이 응답을 바로 그립니다.

## 인증 API

서버가 자체 액세스 토큰(15분)과 리프레시 토큰(마지막 사용 후 30일)을 발급합니다. 한 계정에는 한 로그인만 유효해서, 새로 로그인하면 이전 기기의 토큰이 모두 무효화됩니다.

### POST `/auth/login/{provider}`

- `{provider}`: `kakao`, `google`, `apple`, `demo`, `toss`(대소문자 무관). Apple은 iOS 앱에서만, `toss`는 앱인토스 미니앱(웹 빌드)에서만 씁니다
- 요청: `{ "credential": "..." }`. 카카오는 SDK 액세스 토큰, 구글은 Google Sign-In ID 토큰, Apple은 Sign in with Apple의 identity token. 최대 4,096자
- Apple은 서버가 Apple JWKS(`https://appleid.apple.com/auth/keys`, RS256, `iss`=`https://appleid.apple.com`, `aud`=번들 ID)로 확인하고 `sub`를 사용자 ID로 씁니다. 앱은 이름·이메일을 요청하지 않습니다
- `demo`는 스토어 심사자 전용입니다. `credential`은 서버 설정(`PETGYEBU_DEMO_PASSWORD`)의 데모 비밀번호이고, 맞으면 고정 사용자 `(DEMO, reviewer)`로 로그인합니다. 틀리면 401 `SOCIAL_LOGIN_FAILED`, 서버에 비밀번호가 설정되지 않았으면 503 `SOCIAL_LOGIN_UNAVAILABLE`입니다. 앱은 로그인 화면의 "심사용 로그인" 칸에 입력한 값을 앞뒤 공백만 지우고 그대로 보냅니다(개발 빌드도 같음). 비밀번호는 앱 코드·번들·`EXPO_PUBLIC_*`에 넣지 않습니다. `bootTestRun`에서는 `ok:<아무 ID>`로 로그인합니다
- `toss`는 앱인토스 미니앱 전용입니다. `credential`은 앱인토스 SDK `User.createAnonymousKeyAuthCode()`가 돌려주는 인가 코드(`code`)이며 일회용이고 짧게 유효합니다. 서버가 토스 서버와 mTLS로 통신해 코드를 사용자 식별자(anonKey)로 바꾸고 그 값으로 `(TOSS, 사용자 키)` 사용자를 찾거나 만듭니다. 서버는 클라이언트가 보낸 `anonKey`를 받지 않고 코드 교환 결과로만 사용자를 정합니다. 오류: 401 `SOCIAL_LOGIN_FAILED`는 코드 만료·재사용(토스 오류 4011)일 때만, 503 `SOCIAL_LOGIN_UNAVAILABLE`은 그 밖의 토스 오류와 토스 장애·mTLS·설정 누락입니다. `bootTestRun`에서는 `ok:<아무 ID>`로 로그인합니다. 웹 빌드는 브라우저에서 API를 직접 호출하므로 서버의 `PETGYEBU_CORS_ALLOWED_ORIGINS`에 미니앱 출처를 넣어야 합니다
- 응답 200: 아래 토큰 응답
- 오류: 400 `INVALID_REQUEST`(`provider`·`credential`), 401 `SOCIAL_LOGIN_FAILED`(토큰 검증 실패), 503 `SOCIAL_LOGIN_UNAVAILABLE`(공급자 장애·설정 누락)

```json
{
  "accessToken": "eyJ...",
  "refreshToken": "...",
  "accessExpiresInSeconds": 900
}
```

### POST `/auth/refresh`

- 요청: `{ "refreshToken": "..." }`
- 응답 200: 로그인과 같은 토큰 응답. 새 리프레시 토큰으로 반드시 교체합니다
- 오류: 401 `UNAUTHORIZED`(만료·무효·이미 사용된 토큰) → 소셜 로그인으로 보냅니다
- 같은 리프레시 토큰은 한 번만 성공합니다. 앱은 갱신 요청을 한 번에 하나만 보내고, 동시에 401을 받은 요청들은 진행 중인 갱신 결과를 기다려 함께 사용합니다

### POST `/auth/logout`

- 요청: `{ "refreshToken": "..." }`
- 응답 204. 앱도 보관한 토큰을 지웁니다

## 사용자 API

### GET `/users/me`

응답 200. `provider`는 `KAKAO | GOOGLE | APPLE | DEMO | TOSS`, `petType`은 `CAT | DOG`이며 선택 전에는 `null`입니다.

```json
{ "id": 1, "provider": "KAKAO", "petType": null }
```

### PUT `/users/me/pet`

- 요청: `{ "petType": "CAT" }`
- 응답 200: 갱신된 내 정보(`GET /users/me`와 같은 형식)
- 오류: `petType` 생략·`null`·그 외 값은 400 `INVALID_REQUEST`
- 펫을 바꿔도 지출·예산은 그대로이고, 현재 월 홈의 펫 종류만 바뀝니다

### DELETE `/users/me`

회원 탈퇴, 응답 204. 지출·예산·카테고리 목표·계정이 모두 삭제되고 남은 토큰은 이후 401을 받습니다.

- 요청 본문(선택): `{ "appleAuthorizationCode": "..." }`. 카카오·구글·`DEMO`·`TOSS` 사용자는 본문 없이 보내고, 보내도 무시됩니다
- Apple 사용자는 탈퇴 직전 Apple로 다시 인증해 받은 `authorizationCode`를 넣어야 합니다. 서버가 코드를 Apple 토큰으로 교환해 같은 Apple 사용자인지 확인하고, Apple 토큰을 철회한 뒤 계정을 지웁니다
- 오류(Apple 사용자): 400 `INVALID_REQUEST`(`appleAuthorizationCode` 없음·빈 값·4,096자 초과), 400 `APPLE_REAUTH_FAILED`(코드 만료·재사용, 다른 Apple 사용자), 503 `SOCIAL_LOGIN_UNAVAILABLE`(Apple 장애·서버 키 설정 누락). 어느 오류에서도 아무것도 지우지 않으므로 앱은 로그인 상태를 유지합니다
- `bootTestRun`의 가짜 처리기는 코드 `ok:<로그인한 ID>`면 204, `unavailable`이면 503, 그 밖은 `APPLE_REAUTH_FAILED`입니다

## 홈 API

### GET `/home`

현재 월 전용입니다. 펫·금액 요약만 반환하고 카테고리·지출 목록은 포함하지 않습니다.

```json
{
  "month": "2026-10",
  "petType": "CAT",
  "petState": "CAUTION",
  "budgetAmount": 300000,
  "spentAmount": 165000,
  "usagePercent": 55.0,
  "budgetBalanceAmount": 135000
}
```

- 오류: 409 `PET_REQUIRED`(펫 미선택), 409 `BUDGET_REQUIRED`(현재 월 예산 없음)
- `usagePercent`: 소수 첫째 자리 버림. 앱은 소수부가 0이면 `.0`을 숨깁니다
- `budgetBalanceAmount`: 양수는 남은 금액, 0은 예산 도달, 음수는 절댓값만큼 초과

| 실제 사용률 | `petState` |
| --- | --- |
| 0% 이상 50% 미만 | `STABLE` |
| 50% 이상 80% 미만 | `CAUTION` |
| 80% 이상 100% 미만 | `WARNING` |
| 100% 이상 | `BUDGET_REACHED` |

상태는 버림 전 실제 비율로 판정합니다. 예를 들어 실제 49.99%는 `usagePercent: 49.9`, `STABLE`입니다. 100% 초과도 `BUDGET_REACHED`이며, 초과 문구는 음수 잔액으로 판단합니다.

## 지출 API

생성·단건 조회·수정·목록 항목은 모두 같은 지출 객체를 반환합니다.

```json
{ "id": 42, "amount": 12000, "expenseDate": "2026-10-17", "category": "CAFE", "memo": null }
```

| 필드 | 규칙 |
| --- | --- |
| `amount` | 필수, 1 ~ 100,000,000 정수 |
| `expenseDate` | 필수, 2000-01-01 ~ 오늘(서울 기준). 앱 입력칸은 오늘로 미리 채움 |
| `category` | `FOOD, CAFE, TRANSPORT, SHOPPING, HEALTH, LIVING, OTHER`. 생성 시 생략·`null`이면 `OTHER` |
| `memo` | 선택, 최대 100자(코드 포인트). 빈칸·공백만은 `null`로 저장 |

### POST `/expenses`

- 요청: `{ "amount", "expenseDate", "category"?, "memo"? }`
- 헤더 `Idempotency-Key`(선택): UUID(36자, 대소문자 무관). 앱은 같은 입력의 재시도에 같은 키를, 입력이 바뀌면 새 키를 보낸다.
- 응답 201: 지출 객체
- 응답 200: 같은 사용자·같은 키·같은 본문(정규화 후 `amount`, `expenseDate`, `category`, `memo`)의 재요청. 기존 지출 객체
- 응답 409 `IDEMPOTENCY_KEY_REUSED`: 같은 키에 다른 본문
- 응답 409 `MONTHLY_EXPENSE_LIMIT_EXCEEDED`: `expenseDate`가 속한 달의 지출이 이미 1,000건(사용자별). 같은 키·같은 본문의 재요청(200)은 상한과 관계없이 기존 지출을 돌려준다
- 응답 400 `INVALID_REQUEST`: 키 형식 오류(field `Idempotency-Key`). 본문 검증이 키 조회보다 먼저다

### POST `/expenses/batch`

사진 결과 여러 건을 한 번에 저장합니다(F-M10). 모두 저장되거나 하나도 저장되지 않습니다.

- 인증 필요(`Authorization: Bearer`)
- 헤더 `Idempotency-Key`(선택, UUID): 앱은 항상 보냅니다. 같은 묶음의 재시도에는 같은 키를, 항목 값이 바뀌면 새 키를 보냅니다.
- 요청: `{ "expenses": [ { "amount", "expenseDate", "category"?, "memo"? }, ... ] }`
  - 1~20건. 각 항목 규칙은 `POST /expenses`와 같습니다.
  - 비었거나 21건 이상이면 400 `INVALID_REQUEST`(field `expenses`)입니다.
  - 항목이 `null`이면 400 `INVALID_REQUEST`(field `expenses[i]`)입니다.
  - 항목 값 오류는 field `expenses[i].<필드>`입니다(i는 0부터).
- 응답 201: `{ "expenses": [ 지출 객체, ... ] }`. 요청 순서와 같습니다.
- 응답 200: 같은 사용자·같은 키·같은 본문(정규화 후)의 재요청입니다. 새로 저장하지 않고 기존 지출을 같은 순서로 돌려줍니다.
- 응답 409 `IDEMPOTENCY_KEY_REUSED`: 같은 키에 항목 수나 내용이 다른 본문입니다. 앞 n건만 보낸 재요청도 여기에 해당합니다.
- 응답 409 `MONTHLY_EXPENSE_LIMIT_EXCEEDED`: 저장하면 어느 달이든 지출이 1,000건을 넘습니다. 아무것도 저장하지 않습니다. 같은 키·같은 본문의 재요청(200)은 상한과 관계없이 기존 지출을 돌려줍니다.
- 응답 400 `INVALID_REQUEST`: 키 형식 오류(field `Idempotency-Key`). 본문 검증이 키 조회보다 먼저입니다.
- 원자성: 한 건이라도 실패하면 전체를 저장하지 않습니다. 탈퇴와 겹쳐 외래키 위반이 나면 401 `UNAUTHORIZED`입니다.

### GET `/months/{month}/expenses?limit=20&cursor=...`

- `limit`: 기본 20, 1~50 밖이면 400 `INVALID_REQUEST`(보정하지 않음)
- `category`: 선택. `FOOD, CAFE, TRANSPORT, SHOPPING, HEALTH, LIVING, OTHER` 중 하나면 그 카테고리 지출만 반환합니다. 정렬·`limit`·커서 규칙은 그대로이고 소문자 등 잘못된 값은 400 `INVALID_REQUEST`(`category`). 다음 페이지는 `cursor`와 같은 `category`를 함께 보냅니다. 필터를 바꾸면 커서를 버리고 첫 페이지부터 다시 조회합니다
- `date`: 선택. `YYYY-MM-DD`(서울 기준)이면 그날 지출만 반환합니다. 정렬·`limit`·커서 규칙은 그대로이고 `category`와 함께 쓸 수 있습니다. `{month}` 밖의 날짜·형식 오류·없는 날짜는 400 `INVALID_REQUEST`(`date`), 현재 월의 아직 오지 않은 날짜는 200과 빈 목록입니다. 다음 페이지는 `cursor`와 같은 `date`를 함께 보냅니다. 앱의 달력은 `category`를 보내지 않습니다
- 입력 검증 순서: `month` → `limit` → `category` → `date` → `cursor`
- `cursor`: 첫 요청에는 빼고, 이후에는 직전 응답의 `nextCursor`를 그대로 보냅니다. 해석하지 마세요
- 응답 200: `{ "items": [지출 객체...], "nextCursor": "..." }`. 마지막 페이지는 `nextCursor: null`
- 정렬: 날짜 내림차순, 같은 날짜는 ID 내림차순
- 다른 사용자·다른 월의 커서나 잘못된 형식은 400 `INVALID_CURSOR`. 월을 바꾸거나 지출을 생성·수정·삭제하면 커서를 버리고 첫 페이지부터 다시 조회합니다

### GET `/expenses/{expenseId}`

응답 200: 지출 객체. 수정 화면의 초기값으로 씁니다.

### PATCH `/expenses/{expenseId}`

- 보낸 필드만 바뀝니다. `memo: null`은 메모 삭제입니다
- `amount`·`expenseDate`·`category`를 `null`로 보내면 400입니다. 생성의 `OTHER` 기본값은 적용되지 않습니다
- 날짜를 다른 월로 옮길 수 있습니다. 이때 앱은 이전 월과 새 월의 목록·통계를 모두 다시 조회합니다
- 옮길 달의 지출이 이미 1,000건이면 409 `MONTHLY_EXPENSE_LIMIT_EXCEEDED`이고 지출은 바뀌지 않습니다. 같은 달 안의 수정에는 상한을 적용하지 않습니다
- 응답 200: 수정된 지출 객체

### DELETE `/expenses/{expenseId}`

응답 204. 없는 ID와 다른 사용자의 ID는 구분 없이 404 `EXPENSE_NOT_FOUND`입니다(조회·수정도 동일).

### POST `/expenses/batch-delete`

월별 통계(목록 탭·달력 날짜 목록)와 카테고리별 지출 내역의 선택 모드에서 고른 지출을 한 번에 삭제합니다(F-M03).

- 인증 필요(`Authorization: Bearer`)
- 요청: `{ "ids": [1, 2, ...] }`
  - 1~100개의 양의 정수입니다. 개수 상한은 중복을 포함한 배열 길이로 셉니다. 같은 ID가 여러 번 있어도 한 번만 지우고 `deletedCount`에도 한 번만 셉니다.
  - 비었거나 101개 이상이면 400 `INVALID_REQUEST`(field `ids`)입니다.
  - 0 이하이거나 `null`인 항목은 400 `INVALID_REQUEST`(field `ids[i]`, i는 0부터)입니다.
  - 정수가 아닌 값(문자열·소수 등)은 400 `INVALID_REQUEST`(field `ids`)입니다. 소수(1.5)도 정수로 바꾸지 않고 거부합니다.
- 응답 200: `{ "deletedCount": 2 }`. 실제로 지운 건수입니다.
- 없는 ID와 다른 사용자의 ID는 오류 없이 건너뛰므로 `deletedCount`가 요청한 개수보다 작을 수 있습니다. 404를 돌려주지 않습니다.
- 원자성: 하나의 SQL 문으로 지우므로 모두 지워지거나 하나도 지워지지 않습니다.
- 앱은 삭제 확인 뒤에만 호출하고, 성공하면 영향받은 월의 목록·통계·홈을 다시 조회합니다.

### POST `/expenses/photo-scan`

사진에서 지출 후보를 읽습니다(F-M10). 저장하지 않으며, 앱은 결과를 입력 화면에 채운 뒤 사용자가 확인하고 `POST /expenses`로 저장합니다.

- 인증 필요(`Authorization: Bearer`)
- 요청: `{ "image": "<base64>", "mediaType": "image/jpeg" | "image/png" }`
  - `image`는 data URL 접두사(`data:...;base64,`) 없이 순수 base64입니다.
  - 디코딩한 이미지가 5,242,880바이트(5MB)를 넘으면 400 `INVALID_REQUEST`(`image`)입니다.
  - 요청 본문 전체가 8MB(8,388,608바이트)를 넘으면 서버가 본문을 읽기 전에(인증 확인보다 먼저) 필드 없는 400 `INVALID_REQUEST`를 돌려줍니다. 이 상한은 모든 API에 적용됩니다.
  - `mediaType`이 없거나 `image/jpeg`·`image/png`가 아니면 400 `INVALID_REQUEST`(`mediaType`)입니다.
  - `image`가 없거나 비었거나 base64가 아니면 400 `INVALID_REQUEST`(field `image`)입니다.
- 응답 200: `{ "items": [ { "amount": 5600, "expenseDate": "2026-12-05", "dateEstimated": false, "category": "CAFE" | null, "merchant": "스타벅스" | null } ] }`
  - `dateEstimated`: 사진에 연도가 없어 오늘 기준 가장 가까운 과거 날짜로 추론했거나, 날짜를 못 읽어 오늘로 채웠으면 `true`. 앱은 날짜 아래에 확인 안내를 보인다.
  - `items`는 0건 이상 최대 20건입니다. 0건이면 `items: []`입니다.
  - 서버가 금액 1 ~ 100,000,000, 날짜 2000-01-01 ~ 오늘(서울), 메모 100자 이내, 카테고리 7종 또는 `null` 규칙으로 다시 걸러서 보냅니다. 취소·환불·입금으로 보이는 건은 빠집니다.
  - 연도가 없는 날짜는 오늘 기준 가장 가까운 과거 날짜로 정하고, 날짜를 못 읽었으면 오늘입니다.
- 응답 429 `PHOTO_SCAN_LIMIT_EXCEEDED`: 사용자별 하루(서울 날짜 기준) 한도 초과. 기본 30회이며 실패한 호출도 1회로 셉니다.
- 응답 503 `PHOTO_SCAN_UNAVAILABLE`: Anthropic 장애·시간 초과·API 키 미설정·응답 해석 실패.
- 앱은 결과가 2건 이상이면 체크 목록을 보이고, 고른 건을 `POST /expenses/batch`로 한 번에 저장합니다. 1건이면 `POST /expenses`를 씁니다.
- 처리 순서: 입력 검증(400) → 하루 한도 확인(429) → Anthropic 호출. 검증에 실패한 요청은 Anthropic을 부르지 않고 횟수도 세지 않습니다.
- 시간 제한: 서버는 Anthropic 호출을 20초 안에 끝내고, 앱은 이 API만 30초로 기다립니다(나머지 API는 10초).
- 사진·base64·인식 결과·API 키는 저장하거나 로그에 남기지 않습니다. 메모리에서만 처리합니다.
- 앱에서는 미니앱(토스 웹)에서만 "사진으로 채우기" 버튼을 보입니다. 네이티브 앱에는 버튼이 없어 이 API를 호출하지 않습니다.

## 예산 API

예산은 2000-01부터 서울 기준 현재 월까지 설정·수정할 수 있습니다. 잘못 넣은 과거 예산을 고치거나 예산이 없던 과거 월에 새로 넣을 수 있고, 미래 월 예산은 저장하지 않으며 예산 삭제는 없습니다. 과거 월 예산을 바꾸면 그 달 통계의 예산·사용률·잔액만 바뀌고 홈·펫 상태·인사이트 예측은 현재 월 예산만 씁니다.

### GET `/months/{month}/budget`

응답 200: `{ "month": "2026-10", "amount": 300000 }`. 예산이 없는 월은 `amount: null`입니다. 미래 월·2000-01 이전·형식 오류는 400 `INVALID_REQUEST`(`month`)입니다.

### PUT `/months/{month}/budget`

- 요청: `{ "amount": 300000 }`(1 ~ 100,000,000 정수)
- 응답 200(생성·변경 모두): `{ "month", "amount" }`
- 오류: 미래 월·2000-01 이전·형식 오류 `{month}`는 400 `INVALID_REQUEST`(`month`), 금액 오류는 400(`amount`)
- 현재 월 예산을 월 중간에 바꾸면 사용률·잔액·펫 상태가 새 예산으로 즉시 다시 계산됩니다. 과거 월 예산은 그 달 통계에만 반영됩니다

## 통계 API

### GET `/months/{month}/stats`

현재 월과 과거 월의 숫자 통계를 반환합니다. 펫 필드는 없습니다.

```json
{
  "month": "2026-09",
  "budgetAmount": 300000,
  "spentAmount": 210000,
  "expenseCount": 14,
  "usagePercent": 70.0,
  "budgetBalanceAmount": 90000,
  "categories": [
    { "category": "FOOD", "spentAmount": 120000, "expenseCount": 8, "sharePercent": 57.1 },
    { "category": "CAFE", "spentAmount": 90000, "expenseCount": 6, "sharePercent": 42.9 }
  ]
}
```

- 예산이 없는 월(현재 월 포함)도 200이며, `budgetAmount`·`usagePercent`·`budgetBalanceAmount`만 `null`입니다
- 지출이 0건이면 `spentAmount: 0`, `expenseCount: 0`, `categories: []`
- `categories`: 지출이 있는 항목만 금액 내림차순. 동률이면 `FOOD, CAFE, TRANSPORT, SHOPPING, HEALTH, LIVING, OTHER` 순서
- `sharePercent`: 소수 첫째 자리 **반올림**(`usagePercent`는 버림). 합이 99.9%나 100.1%여도 보정하지 않습니다

### GET `/months/{month}/daily-totals`

그 달 날짜별 지출 합계를 반환합니다(달력용). 지출이 없는 달도 200입니다.

```json
{
  "month": "2026-10",
  "days": [
    { "date": "2026-10-03", "spentAmount": 8700, "expenseCount": 1 },
    { "date": "2026-10-28", "spentAmount": 23000, "expenseCount": 2 }
  ]
}
```

- `days`: 지출이 있는 날만 `date` 오름차순(서울 기준). 지출이 없는 달은 `days: []`
- `spentAmount`·`expenseCount`의 합은 같은 달 통계의 값과 같습니다
- 오류: 잘못된 `{month}`는 400 `INVALID_REQUEST`(`month`)

## 인사이트 API

### GET `/insights`

서울 기준 오늘의 카테고리별 이번 주·지난주 같은 요일 범위 비교와 현재 월 예산 소진 예측을 반환합니다. 요청 파라미터는 없습니다.

```json
{
  "today": "2026-10-28",
  "weekly": {
    "thisWeek": { "from": "2026-10-26", "to": "2026-10-28" },
    "lastWeek": { "from": "2026-10-19", "to": "2026-10-21" },
    "categories": [
      { "category": "CAFE", "thisWeekAmount": 21000, "lastWeekAmount": 8000, "changeAmount": 13000 },
      { "category": "TRANSPORT", "thisWeekAmount": 5000, "lastWeekAmount": 5000, "changeAmount": 0 },
      { "category": "FOOD", "thisWeekAmount": 12000, "lastWeekAmount": 16000, "changeAmount": -4000 }
    ]
  },
  "forecast": {
    "status": "WILL_EXHAUST",
    "dailyAverageAmount": 2392,
    "exhaustionDate": "2026-10-30"
  }
}
```

- `thisWeek`는 이번 주 월요일~오늘, `lastWeek`는 7일 전 같은 요일 범위이며 양 끝을 포함합니다
- `categories`: 두 범위 중 한쪽에라도 지출이 있는 항목만 `changeAmount`(이번 주 - 지난주, 음수 가능) 내림차순. 동률이면 `FOOD, CAFE, TRANSPORT, SHOPPING, HEALTH, LIVING, OTHER` 순서. 지출이 없으면 빈 배열
- 펫·예산이 없어도 200이며 409는 없습니다. 오류는 인증 실패 401뿐입니다

`forecast.status`는 아래 순서로 처음 맞는 하나입니다.

| `status` | 의미 | `dailyAverageAmount` | `exhaustionDate` |
|---|---|---|---|
| `NO_BUDGET` | 현재 월 예산 없음 | `null` | `null` |
| `BUDGET_REACHED` | 지출이 이미 예산 이상 | `null` | `null` |
| `TOO_EARLY` | 1~3일차라 예측 숨김 | `null` | `null` |
| `WITHIN_BUDGET` | 이 속도로 이번 달 끝까지 예산 이내 (지출 0건이면 평균 `0`) | `floor(지출 / 일)` | `null` |
| `WILL_EXHAUST` | 이 속도면 이번 달 안에 예산 소진 | `floor(지출 / 일)` | 예상 소진일 |

## 카테고리 목표 API

카테고리 목표는 달마다 따로 정하며 다음 달로 이어지지 않습니다. `{month}`는 예산과 같이 2000-01부터 서울 기준 현재 월까지, `{category}`는 지출과 같은 7개 값입니다. 한 달의 목표 합은 그 달 예산을 넘을 수 없습니다(같음은 허용). 펫 상태는 카테고리 목표와 무관하게 전체 예산 기준입니다.

### GET `/months/{month}/category-goals`

그 달 목표와 사용 현황을 반환합니다. 목표·예산이 없어도 200입니다.

```json
{
  "month": "2026-09",
  "budgetAmount": 100000,
  "goalTotalAmount": 100000,
  "goalsExceedBudget": false,
  "goals": [
    { "category": "FOOD", "goalAmount": 40000, "spentAmount": 3000, "remainingAmount": 37000, "usagePercent": 7.5 },
    { "category": "CAFE", "goalAmount": 60000, "spentAmount": 70000, "remainingAmount": -10000, "usagePercent": 116.6 }
  ]
}
```

- `goals`: 목표가 있는 카테고리만 `FOOD, CAFE, TRANSPORT, SHOPPING, HEALTH, LIVING, OTHER` 순서(지출 금액 순이 아님)
- `spentAmount`는 통계의 카테고리 `spentAmount`와 같은 값, `remainingAmount = goalAmount - spentAmount`(음수면 초과), `usagePercent`는 홈·통계처럼 소수 첫째 자리에서 **버림**하며 100을 넘을 수 있습니다
- 예산이 없는 달은 `budgetAmount: null`, `goalsExceedBudget: false`
- 예산을 목표 합보다 낮추면 목표는 그대로 두고 `goalsExceedBudget: true`를 내려줍니다
- 오류: 잘못된 `{month}`는 400 `INVALID_REQUEST`(`month`)

### PUT `/months/{month}/category-goals/{category}`

- 요청: `{ "amount": 60000 }`(1 ~ 100,000,000 정수)
- 응답 200(생성·변경 모두): `{ "month": "2026-09", "category": "CAFE", "amount": 60000 }`
- 검사 순서: `month` → `category` → 본문 → 그 달 예산 존재 → 합계 한도
- 오류: 400 `INVALID_REQUEST`(`month`·`category`·`amount`), 409 `BUDGET_REQUIRED`(그 달 예산이 없음), 409 `CATEGORY_GOALS_EXCEED_BUDGET`("카테고리 목표 합계가 월 예산을 넘을 수 없습니다."; `(다른 카테고리 목표 합) + amount > 예산`이며 행은 바뀌지 않음)
- 한도 규칙이 하나뿐이어서 예산이 이미 목표 합보다 낮은 상태에서 목표를 줄이는 PUT도 결과 합이 예산을 넘으면 409입니다. 목표를 삭제하거나 예산을 올려서 풉니다. 그래서 여러 카테고리를 한꺼번에 바꿀 때는 합이 예산을 넘지 않는 순서로 하나씩 보내야 합니다

### DELETE `/months/{month}/category-goals/{category}`

응답 204. 잘못된 `{month}`·`{category}`는 PUT과 같이 400 `INVALID_REQUEST`(`month`/`category`)입니다. 목표가 없거나 그 달 예산이 없어도 400·409 없이 204입니다.

## curl 요청 예시

로컬 `bootTestRun` 기준입니다. 먼저 변수를 설정하고, 로그인 응답의 토큰을 `TOKEN`·`REFRESH`에 넣습니다.

```bash
BASE=http://localhost:8080/api/v1
TOKEN=<accessToken>
REFRESH=<refreshToken>
```

### 인증

```bash
# 로그인 (bootTestRun에서는 "ok:<아무 ID>", 실제는 카카오 액세스 토큰·구글 ID 토큰)
curl -X POST "$BASE/auth/login/kakao" \
  -H 'Content-Type: application/json' \
  -d '{"credential":"ok:test-user-1"}'

# 토큰 갱신
curl -X POST "$BASE/auth/refresh" \
  -H 'Content-Type: application/json' \
  -d "{\"refreshToken\":\"$REFRESH\"}"

# 로그아웃 (204)
curl -X POST "$BASE/auth/logout" \
  -H 'Content-Type: application/json' \
  -d "{\"refreshToken\":\"$REFRESH\"}"
```

### 사용자

```bash
# 내 정보
curl "$BASE/users/me" -H "Authorization: Bearer $TOKEN"

# 펫 선택·변경
curl -X PUT "$BASE/users/me/pet" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"petType":"CAT"}'

# 회원 탈퇴 (204)
curl -X DELETE "$BASE/users/me" -H "Authorization: Bearer $TOKEN"
```

### 홈·예산·통계

```bash
# 현재 월 예산 설정
curl -X PUT "$BASE/months/2026-10/budget" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"amount":300000}'

# 예산 조회
curl "$BASE/months/2026-10/budget" -H "Authorization: Bearer $TOKEN"

# 홈
curl "$BASE/home" -H "Authorization: Bearer $TOKEN"

# 월 통계
curl "$BASE/months/2026-10/stats" -H "Authorization: Bearer $TOKEN"

# 인사이트
curl "$BASE/insights" -H "Authorization: Bearer $TOKEN"

# 카테고리 목표 조회 / 설정 / 삭제 (204)
curl "$BASE/months/2026-10/category-goals" -H "Authorization: Bearer $TOKEN"
curl -X PUT "$BASE/months/2026-10/category-goals/CAFE" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"amount":60000}'
curl -X DELETE "$BASE/months/2026-10/category-goals/CAFE" -H "Authorization: Bearer $TOKEN"
```

### 지출

```bash
# 생성 (201)
curl -X POST "$BASE/expenses" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"amount":12000,"expenseDate":"2026-10-17","category":"CAFE","memo":"라떼"}'

# 월 목록 첫 페이지 / 다음 페이지 / 한 카테고리만
curl "$BASE/months/2026-10/expenses?limit=20" -H "Authorization: Bearer $TOKEN"
curl "$BASE/months/2026-10/expenses?category=CAFE" -H "Authorization: Bearer $TOKEN"
curl "$BASE/months/2026-10/expenses?date=2026-10-28" -H "Authorization: Bearer $TOKEN"
curl "$BASE/months/2026-10/daily-totals" -H "Authorization: Bearer $TOKEN"
curl -G "$BASE/months/2026-10/expenses" --data-urlencode "cursor=<nextCursor>" \
  -H "Authorization: Bearer $TOKEN"

# 단건 조회
curl "$BASE/expenses/42" -H "Authorization: Bearer $TOKEN"

# 일부 수정 (메모 삭제 + 금액 변경)
curl -X PATCH "$BASE/expenses/42" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"amount":9000,"memo":null}'

# 삭제 (204)
curl -X DELETE "$BASE/expenses/42" -H "Authorization: Bearer $TOKEN"

# 여러 건 삭제
curl -X POST "$BASE/expenses/batch-delete" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"ids":[41,42]}'
```

## 오류 코드

| HTTP | `code` | 의미 | 앱 처리 |
| --- | --- | --- | --- |
| 400 | `INVALID_REQUEST` | 입력 오류, `fields` 포함 | 해당 필드에 오류 표시 |
| 400 | `APPLE_REAUTH_FAILED` | Apple 사용자 탈퇴 시 재인증 코드 만료·재사용·다른 Apple 사용자 | "Apple 확인이 끝나지 않았어요. 다시 시도해 주세요.", 로그인 유지 |
| 400 | `INVALID_CURSOR` | 커서 형식 오류, 다른 사용자·월의 커서 | 첫 페이지부터 다시 조회 |
| 401 | `UNAUTHORIZED` | 토큰 없음·무효·만료·종료된 로그인(사유 구분 없음) | 갱신 시도, 실패하면 로그인 화면 |
| 401 | `SOCIAL_LOGIN_FAILED` | 소셜 토큰 검증 실패 | 소셜 로그인 다시 |
| 404 | `EXPENSE_NOT_FOUND` | 없거나 다른 사용자의 지출 | 목록 새로고침 |
| 404 | `NOT_FOUND` | 없는 경로 | - |
| 405 | `METHOD_NOT_ALLOWED` | 지원하지 않는 메서드(`Allow` 헤더 포함) | - |
| 409 | `IDEMPOTENCY_KEY_REUSED` | 같은 `Idempotency-Key`에 다른 본문 | 충돌 안내 문구와 월별 통계 확인 안내 |
| 409 | `MONTHLY_EXPENSE_LIMIT_EXCEEDED` | 지출 날짜가 속한 달의 지출이 이미 1,000건(생성, 다른 달로 옮기는 수정) | 상한 안내 문구 |
| 409 | `PET_REQUIRED` | 펫 미선택 상태에서 홈 호출 | 펫 선택 화면 |
| 409 | `BUDGET_REQUIRED` | 현재 월 예산 없이 홈 호출, 그 달 예산 없이 목표 PUT | 예산 설정 화면, 목표는 예산 입력 안내 |
| 409 | `CATEGORY_GOALS_EXCEED_BUDGET` | 목표 합이 그 달 예산 초과 | 서버 `message`를 그대로 표시 |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | JSON이 아닌 본문 | - |
| 429 | `PHOTO_SCAN_LIMIT_EXCEEDED` | 사진 인식 하루 한도(서울 날짜 기준 30회) 초과 | "오늘은 사진 입력을 더 쓸 수 없어요. 직접 입력해 주세요" |
| 500 | `INTERNAL_ERROR` | 서버 오류 | 재시도 안내 |
| 503 | `SOCIAL_LOGIN_UNAVAILABLE` | 카카오·구글·Apple 장애 또는 서버 설정 누락 | 잠시 후 다시 안내 |
| 503 | `PHOTO_SCAN_UNAVAILABLE` | 사진 인식 장애·시간 초과·키 미설정·응답 해석 실패 | "지금은 사진을 읽을 수 없어요. 직접 입력해 주세요" |

“앱 처리” 열은 `docs/00`의 화면 흐름에서 정리한 권장안이며 서버 계약은 아닙니다.
