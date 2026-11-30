# Sign in with Apple 설계 (F-M01)

- 작성일: 2026-11-30
- 브랜치: 앱 `feature/F-M01-sign-in-with-apple`, 백엔드 `feature/F-M01-sign-in-with-apple`(둘 다 최신 `develop`에서 분기)
- 관련 기능: F-M01 계정과 인증(로그인, 내 정보, 탈퇴)
- 기준 문서: `docs/00-renewal-development-guide.md`(우선), `docs/02-requirements-features.md` F-M01, `docs/api-spec.md` 인증·사용자 API

## 1. 왜 하는가

App Store 제출 전 감사(2026-11-28)에서 막힌 항목 중 첫째다. 앱이 카카오·구글 같은 제3자 로그인만 제공하면 App Store 심사 지침 4.8에 걸린다. iOS에 Sign in with Apple을 추가해 심사를 통과하는 것이 목적이다.

Apple로 가입한 계정은 탈퇴할 때 Apple 토큰도 철회해야 한다(심사 지침 5.1.1(v), Apple의 토큰 철회 요구). 이 철회까지 포함해야 끝난다.

## 2. 목표, 제외, 실패로 보는 것

**목표**

- iOS 로그인 화면에서 Apple로 로그인할 수 있다. 신규 사용자는 기존과 같이 펫 선택 → 예산 → 홈으로 간다.
- Apple 계정으로 탈퇴하면 Apple 재인증 → 서버가 Apple 토큰 철회 → 계정 삭제 순서로 끝난다.
- 백엔드 PR을 먼저 병합·배포하고 앱 PR을 그다음에 낸다. 두 PR은 서로 링크한다.

**제외(사용자 결정)**

- Android의 Apple 로그인. Android에서는 Apple 버튼을 보이지 않는다. iPhone에서 Apple로 가입한 사람은 Android에서 같은 계정으로 들어올 수 없다. 이 한계를 받아들였다.
- 로그인할 때 Apple 리프레시 토큰을 저장하는 방식. 철회는 탈퇴 직전 재인증으로 한다(아래 4절).

**제외(내 결정)**

- 이름·이메일 요청. 우리는 이름·이메일을 저장하지 않으므로 `requestedScopes`를 비운다. Apple 동의 화면도 단순해진다.
- nonce 검증. 카카오·구글도 재전송 방지 nonce를 쓰지 않고, Apple identity token은 수명이 짧다(약 10분). 서버가 nonce를 발급하려면 엔드포인트가 하나 더 필요해서 이번에는 넣지 않는다.
- Apple 서버 알림(server-to-server notifications: 사용자가 iPhone 설정에서 앱 연결을 끊은 경우 등). 받지 않는다. 연결을 끊은 사용자는 다음 로그인 때 Apple이 다시 동의를 묻고 같은 `sub`로 돌아오므로 기존 계정이 그대로 이어진다.
- 같은 사람의 Apple·카카오·구글 계정 통합. F-M01 규칙대로 하지 않는다.

**실패로 보는 것**

- Apple 사용자가 탈퇴했는데 Apple 토큰이 철회되지 않은 채 계정만 지워지는 것
- 다른 Apple ID의 authorization code로 남의 계정을 지울 수 있는 것
- Apple 버튼이 카카오·구글 버튼보다 덜 눈에 띄어 4.8 또는 Apple 버튼 디자인 지침에 걸리는 것
- 카카오·구글 로그인·탈퇴 동작이 바뀌는 것

## 3. 로그인

### 앱

- 패키지: `expo-apple-authentication`(Expo SDK 58, `npx expo install`로 설치). `app.json`에 `ios.usesAppleSignIn: true`와 플러그인을 추가하고 새 개발 빌드를 만든다. API 이름은 SDK 58 문서(https://docs.expo.dev/versions/v58.0.0/sdk/apple-authentication/)로 확인한다.
- 버튼: Apple 공식 `AppleAuthenticationButton`(SIGN_IN, 스타일은 크림 배경에서 잘 보이는 BLACK)을 쓰고, 카카오·구글 버튼과 같은 높이·너비로 맨 위에 둔다(내 결정: Apple 지침의 "동등하게 눈에 띄게"를 확실히 만족). `Platform.OS === 'ios'`이고 `isAvailableAsync()`가 참일 때만 보인다.
- credential: `signInAsync({ requestedScopes: [] })`의 `identityToken`. 비어 있으면 연결 오류(`SocialLoginUnavailableError('apple')`)로 본다. 사용자가 취소하면(`ERR_REQUEST_CANCELED`) 기존처럼 `SocialLoginCancelledError`로 조용히 끝난다.
- 요청: `POST /auth/login/apple`, `{ "credential": "<identityToken>" }`.
- 개발 빌드에서 `EXPO_PUBLIC_DEV_LOGIN_ID`가 있으면 다른 공급자처럼 Apple 시트를 열지 않고 `ok:<id>`를 보낸다. 시뮬레이터 Maestro 흐름은 이 경로로 돈다.
- `Provider` 타입에 `apple`, `Me.provider`에 `APPLE`을 추가한다. 로그아웃 시 Apple SDK에서 할 일은 없다(Apple에는 로그아웃 API가 없음).

### 백엔드

- `Provider`에 `APPLE` 추가. `users.provider`는 `VARCHAR(10)`이고 값 제약이 없어 마이그레이션이 필요 없다.
- `AppleIdTokenVerifier`: `GoogleIdTokenVerifier`와 같은 구조(Nimbus JWKS 캐시, 모르는 kid면 한 번 재조회).
  - JWKS: `https://appleid.apple.com/auth/keys`
  - 알고리즘 RS256, `iss` = `https://appleid.apple.com`, `aud` ∈ 설정된 클라이언트 ID(번들 ID `com.altair.petgyebu`), 만료 확인
  - 반환값: `sub`
  - 오류 매핑은 구글과 같다: 토큰 문제 401 `SOCIAL_LOGIN_FAILED`, JWKS 조회 실패·클라이언트 ID 미설정 503 `SOCIAL_LOGIN_UNAVAILABLE`
- 설정: `petgyebu.social.apple.client-ids`(`PETGYEBU_APPLE_CLIENT_IDS`, 공개 값), `jwk-set-uri` 기본값은 위 주소.
- 로컬 `bootTestRun`의 가짜 검증기는 공급자와 관계없이 `ok:<id>`를 받으므로 그대로 쓴다.

## 4. 탈퇴 (사용자가 고른 방식: 탈퇴 직전 Apple 재인증)

### 계약 변경: `DELETE /users/me`

- 요청 본문(선택): `{ "appleAuthorizationCode": "..." }`
- 카카오·구글 사용자: 본문을 무시하고 지금과 같다(204).
- Apple 사용자:
  1. 코드가 없거나 비어 있으면 400 `INVALID_REQUEST`(`fields: appleAuthorizationCode`).
  2. 서버가 Apple 토큰 엔드포인트(`POST https://appleid.apple.com/auth/token`, `grant_type=authorization_code`)로 코드를 교환한다.
  3. 응답의 `id_token`을 3절 검증기로 확인하고 `sub`가 이 사용자의 `provider_user_id`와 같은지 본다. 다르면 400 `APPLE_REAUTH_FAILED`이고 아무것도 지우지 않는다. 다른 Apple ID로 남의 계정을 지우는 것을 막는다.
  4. 받은 `refresh_token`을 `POST https://appleid.apple.com/auth/revoke`(`token_type_hint=refresh_token`)로 철회한다.
  5. 기존 탈퇴 트랜잭션(F-M01 규칙)을 실행한다. 응답 204.
- 코드 교환 단계에서 Apple이 `invalid_grant`(코드 만료·재사용)를 돌려주거나 `id_token`이 검증되지 않으면 400 `APPLE_REAUTH_FAILED`. 앱은 "Apple 확인이 끝나지 않았어요. 다시 시도해 주세요."를 보여 주고 로그인 상태를 유지한다.
- 401을 쓰지 않는 이유(내 결정): 앱의 `request()`는 401이면 토큰을 갱신하고 같은 본문을 다시 보내며(이미 쓴 코드를 재전송), `deleteAccount`는 401을 "세션이 끝남"으로 보고 로컬 로그아웃한다. 401로 두면 사용자는 로그아웃되고 계정은 남는다. 401은 지금처럼 "우리 세션이 무효"에만 쓴다.
- Apple 장애·타임아웃, Apple 키 설정 누락은 503 `SOCIAL_LOGIN_UNAVAILABLE`. 이때는 계정을 지우지 않는다.
- 순서는 철회를 먼저 하고 삭제를 나중에 한다(내 결정). 철회 뒤 DB 삭제가 실패하면 계정은 남고 Apple 연결만 끊긴다. 사용자가 다시 탈퇴하면 Apple이 재동의를 받은 뒤 정상 처리되므로 복구 가능하다. 반대 순서는 "계정은 지웠는데 철회는 못 함"이 생길 수 있어 실패 조건에 걸린다.
- 철회는 새 트랜잭션 밖에서 한다. 외부 HTTP 호출 동안 DB 트랜잭션을 열어 두지 않는다.

### Apple client secret

- 토큰 교환·철회에는 client secret이 필요하다. 서버가 요청할 때마다 ES256 JWT를 만든다: 헤더 `kid` = 키 ID, 클레임 `iss` = 팀 ID, `sub` = 클라이언트 ID(번들 ID), `aud` = `https://appleid.apple.com`, `iat` = 지금, `exp` = 지금 + 5분.
- 설정:
  - `PETGYEBU_APPLE_TEAM_ID`, `PETGYEBU_APPLE_KEY_ID`: 공개 값, Cloud Run 환경 변수
  - `PETGYEBU_APPLE_PRIVATE_KEY`: `.p8` 내용(PEM). Secret Manager(서울 단일 복제, 런북 §3 방식)에 넣는다. 로그·에러 메시지에 남기지 않는다
- 키 설정이 빠져 있어도 앱은 뜨고 Apple 로그인도 된다. 로그인에는 secret이 필요 없다. Apple 사용자 탈퇴만 503이 된다.
- 로컬 `bootTestRun`: 가짜 Apple 탈퇴 처리기를 둔다. 코드 `ok:<id>`를 받으면 `sub = <id>`로 보고 철회는 성공으로 친다. 그 밖의 코드는 400 `APPLE_REAUTH_FAILED`.

### 앱

- 설정 → 회원 탈퇴 → 기존 확인 → (Apple 사용자만) `signInAsync({ requestedScopes: [] })`로 재인증 → `authorizationCode`를 본문에 넣어 `DELETE /users/me`.
- 재인증을 취소하면 탈퇴를 멈추고 설정 화면에 머문다. 오류 문구는 띄우지 않는다.
- 개발 빌드(`ok:<id>` 경로)에서는 시트 없이 `ok:<devId>`를 코드로 보낸다.
- 서버가 탈퇴를 끝냈으므로 Apple 사용자에게는 `unlinkSocial`이 할 일이 없다(no-op).
- 기존 401 처리(세션이 이미 사라진 경우 로컬 로그아웃)는 그대로 둔다.

## 5. 문서

- 앱 `docs/api-spec.md`: provider 목록에 `apple`과 Apple credential 설명, `DELETE /users/me` 본문과 새 오류.
- 앱 `docs/02-requirements-features.md` F-M01: 로그인 공급자에 Apple(iOS 전용) 추가, 탈퇴 줄에 Apple 재인증·철회.
- 백엔드 `docs/00` API 절, `docs/11-deploy-runbook.md` 비밀값·환경 변수 목록.
- 개인정보처리방침(`~/Desktop/petgyebu-policy`): 처리 위탁·로그인 수단에 Apple을 추가한다. 공개 전 빈칸을 채울 때 같이 반영한다.

## 6. 검증

- 백엔드 테스트:
  - Apple 검증기(서명·iss·aud·만료, 키 교체 재조회, 장애 503). 테스트 키로 만든 JWT와 로컬 JWKS 서버를 쓴다
  - client secret JWT 클레임
  - 탈퇴: 코드 없음 400 `INVALID_REQUEST`, sub 불일치·`invalid_grant` 400 `APPLE_REAUTH_FAILED`(삭제 안 됨), Apple 장애 503(삭제 안 됨), 정상 204(철회 호출 후 삭제). 카카오·구글 탈퇴 회귀
- 앱 Jest:
  - Apple 버튼은 iOS·사용 가능할 때만 표시
  - 취소는 조용히 종료
  - identityToken 없음은 연결 오류
  - Apple 탈퇴는 코드를 담아 호출하고, 재인증 취소 시 탈퇴 API를 부르지 않음
  - `APPLE_REAUTH_FAILED`는 문구를 보여 주고 로그인 상태를 유지
  - 서버 `provider`가 `APPLE`이면 앱 공급자도 `apple`(지금 `toProvider`는 KAKAO 외를 모두 google로 바꾼다)
  - 카카오·구글 탈퇴는 본문 없음
- Maestro(iOS 시뮬레이터, `bootTestRun`, 새 계정 ID):
  - Apple 버튼 로그인 → 펫 → 예산 → 홈
  - Apple 계정 회원 탈퇴
  - 기존 로그인·탈퇴 흐름 회귀
- 실제 Apple 확인(Apple Developer Program 가입 뒤, 별도 단계):
  1. App ID에 Sign in with Apple을 켜고 SIWA 키(.p8)를 만든다
  2. Secret Manager·Cloud Run에 값을 넣고 백엔드를 배포한다
  3. 실제 기기나 서명된 빌드로 로그인한다
  4. 탈퇴 후 iPhone 설정 → Apple ID → "Apple로 로그인" 목록에서 펫계부가 사라졌는지 확인한다

  이 단계를 실행하기 전에는 완료로 보고하지 않는다.

- 병합 시점(사용자 결정, 2026-11-30): Apple Developer Program 승인을 기다리지 않는다. 시뮬레이터·`bootTestRun`·Maestro·Jest·백엔드 테스트가 통과하면 백엔드 PR → 배포 → 앱 PR 순으로 `develop`에 병합한다. Apple 키가 없는 동안 운영에서는 Apple 사용자 탈퇴만 503이고 기존 사용자 영향은 없다. 실제 Apple 확인은 승인 뒤 별도 작업으로 하고, 다음 출시 PR(`develop` → `main`) 전에 반드시 끝낸다. PR 본문에 "실제 Apple 확인 미실행"을 적는다.

## 7. 빌더에게 맡기는 것

- Apple 오류 응답 파싱 세부, HTTP 클라이언트 선택(기존 카카오 검증기와 같은 방식 권장)
- 클래스·파일 이름과 패키지 내 배치
- 탈퇴 버튼 진행 표시(재인증 시트가 떠 있는 동안 중복 탭 방지)
- Maestro 흐름 파일 이름과 README 갱신 방식
