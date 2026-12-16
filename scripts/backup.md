# 도링 기록 백업과 복구

백업은 실행 시점에 서버에 저장된 암호문과 버전 번호만 보관합니다. 기기에 남은 전송 대기 기록은 동기화 후 다음 백업에 포함됩니다. 같은 내용과 번호는 한 번만 저장하며 이전 파일을 자동으로 삭제하지 않습니다. 서버 연결이 끊기거나 응답이 잘못되면 기존 백업을 그대로 두고 오류로 종료합니다.

## 설정과 실행

Node.js 24.7 이상에서 실행합니다. 저장소와 동기화 폴더 밖에 현재 사용자만 읽고 쓸 수 있는 설정 파일을 둡니다. 파일 권한은 `0600`입니다. 아래 세 항목의 예시 값을 모두 바꿉니다.

```json
{
  "endpoint": "https://SERVICE.ACCOUNT.workers.dev/api/book",
  "proof": "READ_ONLY_PROOF",
  "directory": "/ABSOLUTE/PATH/TO/PRIVATE/BACKUPS"
}
```

- `endpoint`는 소유한 Worker의 정확한 HTTPS 주소를 사용합니다. 이전 중에는 기존 도링 Sites의 `/api/book`도 허용합니다. 리디렉션은 따르지 않습니다.
- `proof`는 32바이트 무작위 값을 소문자 16진수 64자로 표현한 읽기 전용 증명입니다. 이 문자열의 UTF-8 바이트를 SHA-256으로 해시한 소문자 16진 문자열을 Worker의 `JOURNAL_READ_CHECK`에 등록합니다. 기존 Sites는 읽기 전용 증명이 없어 이전 중에 한해 기존 `x-journal` 증명이 필요합니다. 이 값은 편집도 가능하므로 별도로 보호합니다. QR이나 복호화 열쇠를 설정에 넣지 않습니다.
- `directory`는 저장소 밖의 개인 iCloud Drive 백업 폴더 절대 경로입니다. 설정 파일과 복호화 열쇠는 백업 폴더 밖에 따로 보관합니다.

```sh
node scripts/backup.mjs /ABSOLUTE/PATH/TO/backup.json
```

주기적으로 실행할 때는 Node와 스크립트의 경로도 절대 경로로 지정합니다. `created`는 새 파일 저장, `unchanged`는 기존 파일 검증 성공을 뜻합니다. Mac이 꺼져 있거나 iCloud 동기화가 중지되면 최신 사본이 다른 기기에 없을 수 있습니다. 마지막으로 성공한 버전을 정기적으로 확인합니다.

## 이 Mac의 예약 백업

사용자 LaunchAgent `kr.doring.backup`이 로그인 시와 한 시간 간격으로 실행됩니다. 암호화된 사본은 `~/Library/Application Support/Doring/Backups`에 있습니다. 이전 시점의 iCloud 사본은 별도로 보관합니다. 예약 작업은 `runtime/scripts/backup.mjs`에 복사한 버전으로 실행합니다. 설정과 로그를 다른 사람에게 보내거나 저장소에 올리지 않습니다.

```sh
launchctl print "gui/$(id -u)/kr.doring.backup"
tail -n 3 "$HOME/Library/Application Support/Doring/backup.log"
```

마지막 종료 코드가 0인지 확인합니다. 서버에 장애가 있거나 Mac이 꺼져 있다면 다음 성공 시점에 서버의 최신 암호문을 저장합니다. 두 백업 사이에 바뀐 모든 버전이 저장되지는 않습니다.

## 복구

1. 서버가 일시적으로 응답하지 않으면 먼저 연결 복구를 기다립니다. 장애만으로 과거 기록을 쓰지 않습니다.
2. 데이터가 실제로 유실됐으면 두 기기의 편집과 동기화를 잠시 중단합니다. 기기에서 아직 보내지 못한 변경 사항이 있다면 브라우저 데이터를 지우지 않습니다. 현재 서버 기록을 읽을 수 있으면 별도 백업을 먼저 만듭니다.
3. 복구할 버전의 폴더를 그대로 보존하고 다음 명령으로 확인합니다. `r` 다음 숫자가 버전이며 그 뒤 값은 파일의 SHA-256입니다. 같은 버전에 서로 다른 파일이 있으면 자동으로 선택하지 않습니다.

```sh
node scripts/backup.mjs --verify /ABSOLUTE/PATH/TO/rVERSION-HASH/book.json
```

4. `verified`는 파일 형식과 체크섬이 맞는다는 뜻입니다. 원래의 도링 링크로 별도의 격리된 복구 환경에서 복호화해 내용도 확인합니다. 백업만으로는 복호화할 수 없습니다.
5. 서버에 정상적인 행이 남아 있으면 기존 편집 권한으로 `PUT /api/book`에 **현재 서버의** `revision`과 복구할 파일의 `payload`를 보냅니다. 새 버전으로 저장되며 409 응답이면 동시 변경이 있었으므로 중단합니다. 빈 D1에는 `worker/schema.sql`로 테이블을 만들고 관리자 권한으로 아래 매개변수화된 SQL을 한 번 실행합니다. 첫 값은 기존 기기와 서버, 백업에서 확인한 최대 버전보다 큰 새 정수이고 둘째 값은 검증한 `payload`입니다. 기존 행이 있다면 삽입이 실패해야 합니다.

```sql
INSERT INTO book (id, revision, payload) VALUES (1, ?, ?);
```

6. 복구 후 두 기기에서 같은 기록이 열리는지 확인하고 대기 중인 변경과 충돌을 검토합니다. 새 백업을 만든 뒤 정기 실행을 재개합니다.
