# 앱인토스 웹 미니앱 출시 설계

- 작성일: 2026-12-01
- 브랜치: 앱·백엔드 모두 최신 `develop`에서 분기(이름은 계획에서 정한다)
- 관련 기능: F-M01 계정과 인증, 전체 화면(웹 동작)
- 기준 문서: `docs/00-renewal-development-guide.md`(우선), `docs/api-spec.md` 인증 API
- 앱인토스 근거: 공식 문서(apps-in-toss-docs MCP, https://developers-apps-in-toss.toss.im)

## 1. 왜 하는가

사용자는 Petgyebu를 **토스 앱 안의 미니앱(앱인토스)**으로 먼저 출시하기로 했다. App Store(연 $99, Apple Developer Program 미가입)와 Play(신규 개인 계정은 테스터 12명 × 14일)보다 출시 부담이 작다. 사업자등록은 하지 않는다.

앱인토스 미니앱 안에서 "로그인"은 토스 로그인만 허용되고, 토스 로그인은 사업자등록이 필수다. 그래서 사업자 없이 쓸 수 있는 **사용자 식별키(anonKey)**로 사용자를 구분한다. 서버가 요청자를 안전하게 확인하려면 **인증 코드 교환** 방식(`User.createAnonymousKeyAuthCode` → 파트너 서버가 mTLS로 교환)을 써야 하고, 이 API는 **웹 미니앱**(`@apps-in-toss/web-framework` 3.6.0 이상)에서 쓸 수 있다. 그래서 React Native(Granite) 미니앱이 아니라 웹 미니앱으로 간다.

2026-12-01 스파이크에서 지금 Expo 앱을 `expo export --platform web`(`web.output: "single"`)으로 빌드해 브라우저에서 `bootTestRun`과 연결했다. 로그인 → 펫 → 예산 → 홈 → 지출 기록 → 월별 통계·달력 → 이번 주 돌아보기 → 설정이 동작했다(결과물 13MB, 한도 100MB). 그래서 화면과 로직을 다시 짜지 않고 **같은 코드를 웹으로 빌드해 미니앱으로 싣는다.**

## 2. 목표, 제외, 실패로 보는 것

**목표**

- 토스 앱에서 미니앱을 열면 소개 화면 → "시작하기" → 펫 선택 → 예산 → 홈까지 가고, 지출 기록·수정·삭제, 월별 통계, 이번 주 돌아보기, 카테고리 목표, 설정이 네이티브 앱과 같게 동작한다.
- 미니앱을 닫았다 다시 열면 같은 데이터로 바로 홈이 열린다(체크리스트 "사용자 식별키 발급" 항목).
- 같은 저장소에서 iOS·Android 네이티브 앱(카카오·구글·Apple·심사용 로그인)은 지금과 똑같이 유지된다(사용자 결정).
- 사업자등록 없이 출시할 수 있다.

**제외**

- 토스 로그인, 토스페이, 인앱 결제, 광고, 프로모션(모두 사업자 필요 또는 이번 범위 밖)
- 토스 미니앱 계정과 네이티브 앱 계정(카카오·구글·Apple) 연결. 같은 사람이라도 별개 계정이다(내 결정).
- TDS(토스 디자인 시스템) 적용. 필수가 아니고, TDS WebView는 React 18을 요구하는데 앱은 React 19다(내 결정).
- 일반 웹사이트로 공개 배포. 웹 빌드는 앱인토스 전용이다.
- 장기 미접속 데이터 자동 파기. 토스 탈퇴를 알려 주는 콜백이 anonKey에는 없어 남는 데이터가 생기지만, 이번에는 앱 안 회원 탈퇴로만 지운다(개인정보처리방침에 적는다).
- 네이티브 앱 동작 변경

**실패로 보는 것**

- 클라이언트가 보낸 anonKey를 서버가 그대로 믿는 것(남의 키로 남의 가계부를 볼 수 있음). 서버는 교환 API로 받은 anonKey만 쓴다.
- mTLS 인증서·개인 키가 저장소, 앱 번들, 로그에 남는 것. 인증 코드·anonKey·우리 토큰을 로그에 남기는 것.
- 네이티브 번들에 앱인토스 SDK가, 웹 번들에 카카오·구글·Apple SDK가 섞여 동작이 깨지는 것
- 체크리스트 위반으로 검수 반려: 진입 즉시 바텀시트, 다크 모드, 토스 내비게이션 바의 뒤로가기와 우리 뒤로가기가 동시에 보임, 앱 설치 유도, 서버 렌더링(SSR)
- 웹에서 눌러도 아무 일도 안 일어나는 버튼(지금 `Alert.alert`를 쓰는 지출 삭제·회원 탈퇴가 그렇다)

## 3. 접근 방식(사용자 결정: A)

- **A. 플랫폼별 파일로 나누기(선택).** 웹과 네이티브가 다른 부분만 `*.web.ts(x)` 파일로 둔다. Expo(Metro)가 웹 빌드에서는 `.web` 파일을, 네이티브에서는 기본 파일을 고른다. 나뉘는 곳이 파일 단위로 보이고, 서로의 SDK가 번들에 섞이지 않는다. 같은 역할의 파일이 두 벌이 되는 것은 감수한다.
- B. 빌드 환경 변수(`EXPO_PUBLIC_TARGET=toss`)로 코드 안에서 분기. 분기가 화면 곳곳에 흩어지고 SDK가 섞이기 쉬워 고르지 않았다. 웹은 앱인토스 전용이라 "웹 = 앱인토스"로 충분하다.
- 패키징은 한 가지로 간다. Expo 웹 빌드 결과(`dist`)를 `@apps-in-toss/web-framework`로 감싸 `.ait`를 만든다(공식 "기존 웹 프로젝트에 SDK 연동하기": `npx ait init` → `apps-in-toss.config.ts`의 `webBundleDir: "dist"`). 웹용 프로젝트를 새로 만드는 것은 코드 재사용이라는 목적에 어긋난다.

## 4. 인증 흐름

```
미니앱(웹)                 우리 백엔드                         앱인토스 서버
"시작하기" 누름
createAnonymousKeyAuthCode()  → { code, expiresIn(300초) }
POST /auth/login/toss {credential: code} →
                            POST /api-partner/v1/apps-in-toss/users/anon-key/exchange (mTLS) {code}
                            ← { resultType: SUCCESS, success: { anonKey } }
                            (TOSS, anonKey) 사용자 찾기/만들기 → 우리 access·refresh 토큰
← 토큰
이후는 지금과 같다(/home으로 단계 결정, 리프레시 토큰은 Storage에 저장)
```

## 5. 백엔드

- `Provider`에 `TOSS`를 추가한다. 기존 `POST /api/v1/auth/login/{provider}`를 그대로 써서 `POST /auth/login/toss`, 본문 `{ "credential": "<인증 코드>" }`이다. `users.provider`는 `VARCHAR(10)`이고 CHECK가 없어 마이그레이션은 필요 없다.
- `TossAnonKeyVerifier`(이름은 빌더 몫):
  - 인증 코드를 `POST https://apps-in-toss-api.toss.im/api-partner/v1/apps-in-toss/users/anon-key/exchange`에 mTLS로 보내고 `anonKey`를 사용자 ID로 돌려준다. `ProviderSocialIdentityVerifier`의 `switch`에 붙인다(기존 `requireStorable`로 255자 제한도 그대로 적용).
  - 응답 봉투: 비즈니스 오류도 HTTP 200에 `resultType: FAIL`로 온다. `resultType`이 `SUCCESS`가 아니면 실패다.
  - 오류 대응: `4011`(코드 무효·만료·재사용) → 401 `SOCIAL_LOGIN_FAILED`. `4095`(요청 한도), 타임아웃, 네트워크 오류, 5xx, 그 밖의 `resultType` → 카카오 검증기가 외부 장애를 다루는 방식과 같게 맞춘다(지금 코드의 응답 코드를 따른다).
  - 연결·응답 시간 제한은 `SocialLoginConfig`의 기존 값(2초·3초)을 쓴다.
  - 설정: `petgyebu.social.toss.*`(mTLS 인증서 PEM, 개인 키 PEM, 기본 URL). 인증서나 키가 비어 있으면 503 `SOCIAL_LOGIN_UNAVAILABLE`(경로 꺼짐, DEMO·Apple과 같은 방식). 운영 값은 Secret Manager에 두고 `deploy.yml`에 연결한다. Secret 생성과 배포 반영은 사용자 확인 뒤 별도 단계다(Apple·데모 때와 같다).
- 탈퇴: `TOSS`는 카카오·구글처럼 본문 없이 바로 지운다. anonKey에는 토스 쪽 연결 해제 API가 없다.
- `bootTestRun`: 가짜 검증기가 이미 모든 공급자의 `ok:<id>`를 받으므로 `TOSS`도 따로 할 일이 없다(확인만 한다).
- CORS: 지금 백엔드에는 CORS 설정이 없다. `/api/v1/**`에 대해 설정 값으로 받은 Origin만 허용한다. 운영 값은 `https://<appName>.apps.tossmini.com`과 QR 테스트용 `https://<appName>.private-apps.tossmini.com`이다(`appName`은 콘솔 등록 뒤 정해짐). `Authorization`, `Content-Type`, 기존 멱등 키 헤더 등 앱이 실제로 보내는 헤더를 허용한다. 값이 비어 있으면 CORS를 열지 않는다(네이티브는 영향 없음).
- 한 활성 로그인 규칙, 토큰 수명, 다른 API는 그대로다.

## 6. 앱

플랫폼별로 나뉘는 파일(웹은 `.web` 파일):

| 역할 | 네이티브(지금 그대로) | 웹(새로 만듦) |
|---|---|---|
| 리프레시 토큰 저장 | `token-store.ts`(SecureStore) | `token-store.web.ts`: 앱인토스 `Storage`(문자열 저장, 토스 앱 삭제 시 삭제). AsyncStorage 금지 |
| 공급자 자격 증명 | `social-credential.ts`(카카오·구글·Apple SDK) | `social-credential.web.ts`: `toss`는 `User.createAnonymousKeyAuthCode()`의 `code`, 개발 빌드에서 `EXPO_PUBLIC_DEV_LOGIN_ID`가 있으면 `ok:<id>`. 로그아웃·연결 해제 SDK 호출은 없음 |
| 로그인 화면 | `sign-in.tsx`(카카오·구글·Apple·심사용) | `sign-in.web.tsx`: 소개 화면 |
| 날짜 선택 | `expense-date-field.tsx`(`@expo/ui`) | 웹용: 브라우저 날짜 입력(같은 최소·최대 날짜 규칙) |
| 확인창 | `Alert.alert` | 웹에서 동작하는 확인창(지출 삭제·회원 탈퇴) |

- **소개 화면(웹, 내 결정).** 미니앱 첫 진입이나 탈퇴·세션 만료 뒤에 보인다. 지금 로그인 화면의 펫 그림과 소개 문구, "시작하기" 버튼, "만 14세 미만은 가입할 수 없어요", 개인정보처리방침 링크를 둔다. "시작하기"를 누르면 `signIn('toss')`. 자동으로 계정을 만들지 않는 이유는 (1) 탈퇴 직후 빈 계정이 저절로 생기지 않게 하고, (2) 체크리스트의 "진입 즉시 바텀시트 금지"·"서비스 설명 제공" 취지에 맞고, (3) 지금의 `signedOut` → `sign-in` 화면 구조를 그대로 쓰기 위해서다. 한 번 시작한 뒤에는 저장된 리프레시 토큰으로 바로 홈이 열린다. 이전에 "첫 펫 화면에 14세 문구"라고 말한 기본값을 이것으로 바꾼다.
- 오류 문구: SDK 호출 실패(토스 앱 밖에서 열림, 오래된 토스 앱 등)와 503은 기존 "지금은 로그인할 수 없어요…", 401은 기존 "로그인에 실패했어요. 다시 시도해 주세요."를 쓴다.
- `Provider` 타입에 `toss`, `Me.provider`에 `TOSS`를 추가한다. 설정 화면 표시는 "토스로 시작함". 웹 설정 화면에서는 로그아웃 버튼을 숨기고(다시 시작하면 같은 계정이라 의미가 없다) 회원 탈퇴는 남긴다. 탈퇴하면 소개 화면으로 돌아간다.
- 확인창: `Alert.alert`는 react-native-web에서 아무 일도 하지 않아 웹에서 지출 삭제·회원 탈퇴가 동작하지 않는다. 두 곳 모두 웹에서도 보이는 확인창이 필요하다. 네이티브는 지금의 시스템 확인창을 유지한다.
- 개인정보처리방침 링크: 지금은 `expo-web-browser`의 `openBrowserAsync`다. 법률 고지 외부 링크는 허용 범위이므로, 웹에서도 정상적으로 열리기만 하면 된다(열리는 방식은 빌더가 앱인토스 문서로 확인).
- 웹 출력: `app.json`의 `web.output`을 `"server"`에서 정적 출력으로 바꾼다(SSR 금지). 스파이크에서는 `"single"`로 동작했다. 네이티브 빌드에는 영향이 없다.
- 앱인토스 설정: `@apps-in-toss/web-framework`(3.6.0 이상) 설치, `apps-in-toss.config.ts`(`appName`은 콘솔 등록값, `webBundleDir: "dist"`, 권한 없음). 빌드 명령은 `expo export --platform web` 뒤 앱인토스 빌드로 `.ait`를 만드는 npm 스크립트로 묶는다. 이 패키지가 네이티브 번들에 들어가지 않아야 한다(`.web` 파일에서만 import).
- 체크리스트 대응:
  - 라이트 모드: `app.json`이 이미 `userInterfaceStyle: "light"`이고 테마도 하나다. 웹에서도 라이트로 보이는지만 확인한다.
  - 내비게이션 바: 앱인토스 내비게이션 바(로고·이름, 더보기, 닫기)를 쓴다. 우리 스택 헤더의 뒤로가기와 토스 바의 뒤로가기가 동시에 보이면 안 된다. 첫 화면에서 뒤로가기를 누르면 미니앱이 닫혀야 한다. 어떻게 맞출지는 앱인토스 내비게이션 바 문서를 보고 빌더가 정한다.
  - 확대·축소 제스처 끄기, 상호작용 2초 이내, HTTPS만, 앱 설치 유도 없음.
- `EXPO_PUBLIC_API_BASE_URL`: 웹 운영 빌드는 운영 API 주소를 쓴다. 비밀값은 여전히 넣지 않는다.

## 7. 문서·정책

- 앱 `docs/api-spec.md`(provider `toss`, 인증 코드), `docs/02-requirements-features.md` F-M01, `docs/00`, README(웹 빌드·로컬 확인·`.ait` 만들기)
- 백엔드 `docs/00`, `docs/11-deploy-runbook.md`(mTLS 인증서 Secret 등록·교체, CORS Origin 설정), 백로그
- 개인정보처리방침(petgyebu-policy): 앱인토스 미니앱에서 수집하는 항목(토스 사용자 식별키, 이름·이메일 등은 받지 않음), 보관과 파기(앱 안 회원 탈퇴 시 즉시 삭제, 토스 탈퇴만으로는 삭제되지 않음), 위탁·제공(앱인토스 서버와 식별키 교환). 법률 검토는 여전히 열린 항목이다.

## 8. 사용자가 할 일(코드 밖)

1. 앱인토스 콘솔 가입, 개인(비사업자) 워크스페이스와 미니앱 등록 → `appName` 확정
2. 콘솔 "개발 > mTLS 인증서"에서 인증서 발급(비사업자에서 열리는지 여기서 확정된다)
3. 인증서·키를 Secret Manager에 등록(파이프로만, 값 출력 금지)과 배포에 대한 확인
4. 토스 앱에서 QR로 실제 확인(만 19세 이상, 워크스페이스 멤버)

## 9. 위험과 먼저 확인할 것

- **`.ait` 패키징(가장 먼저).** Expo 웹 결과물이 `@apps-in-toss/web-framework` 빌드로 묶이는지, React 19와 패키지 요구 버전이 충돌하지 않는지 아직 해 보지 않았다. 계획의 첫 작업으로 확인하고, 안 되면 멈추고 다시 설계한다.
- 비사업자 워크스페이스의 mTLS 발급: 문서에 막는 조건은 없지만 명시도 없다. 콘솔에서 확인되기 전까지 백엔드 교환은 가짜 검증기로만 시험할 수 있다.
- 토스 앱 안에서의 라우팅: 새로고침·딥링크에서 `index.html`로 돌아오는지, 토스 내비게이션 바와 우리 스택이 어떻게 겹치는지는 QR 테스트로만 확인된다.
- 스파이크에서 지출 카테고리가 "식비" 대신 "기타"로 저장됐다. 웹 버그인지 조작 실수인지 가리지 못했다. 웹 확인 때 다시 본다.

## 10. 검증

- 백엔드: 검증기 단위 테스트(성공 → anonKey, `4011` → 401, `4095`·타임아웃·5xx → 외부 장애 처리, 인증서 미설정 → 503, `SUCCESS`인데 `anonKey` 없음 → 실패), CORS 테스트(허용 Origin만, 설정 없으면 닫힘), API 테스트(`/auth/login/toss` → `/users/me`의 provider `TOSS` → 탈퇴 204), 카카오·구글·Apple·데모 회귀
- 앱 Jest: 웹 자격 증명(코드 반환, 개발 빌드 `ok:<id>`, SDK 실패 → 사용 불가 오류), 웹 토큰 저장소, 소개 화면(시작하기 → `signIn('toss')`, 14세 문구, 대기·오류 처리), 설정(웹에서 로그아웃 숨김, "토스로 시작함"), 웹 확인창(취소 시 삭제 안 함, 확인 시 삭제), 기존 테스트 전부 통과
- `npm run lint`, `npm run typecheck`, `npm test`
- 네이티브 회귀: iOS 시뮬레이터 Maestro 주요 흐름(로그인·기록·탈퇴)이 그대로 통과
- 웹: 브라우저에서 `bootTestRun`과 연결해 소개 → 시작하기(`ok:<id>`) → 펫 → 예산 → 홈 → 지출 기록·수정·삭제 → 통계 → 설정 → 탈퇴 → 소개 화면. 결과를 PR에 적는다.
- 토스 앱 QR 확인: 사용자 콘솔 작업 뒤, 사용자와 함께 진행. 실행하지 않았으면 완료로 보고하지 않는다.

## 11. 빌더에게 맡기는 것

- 파일·클래스 이름, 웹 확인창과 날짜 입력의 모양
- 앱인토스 `Storage`·`User` import 경로와 SDK 정확한 버전(3.6.0 이상)
- 토스 내비게이션 바와 스택 헤더를 맞추는 방법, 개인정보처리방침 링크를 여는 방법
- 웹 빌드·`.ait` 패키징 스크립트 구성
- 웹 확인 자동화 도구(브라우저 수동 확인 또는 자동화)
