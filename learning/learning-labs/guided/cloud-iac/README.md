# cloud-iac 실행 가이드

서비스의 상세 가이드와 같은 절차입니다. 본문의 `/learning/workshops/` 링크는 Learning OS에서 엽니다.

## 목적과 개념

IaC(Infrastructure as Code)는 cloud 자원의 원하는 상태를 코드로 적고 **plan(예정 차이 검토) → apply(실제 반영)**하는 방법입니다. **state**는 코드의 자원과 실제 resource ID의 대응 기록이고, **drift**는 콘솔 수동 변경 등으로 코드와 실제 상태가 달라진 상황입니다. **IAM**은 누가 어떤 API를 할 수 있는지, **security group**은 어떤 네트워크 연결을 받을 수 있는지 정합니다. 역할 권한과 네트워크 허용은 서로 대신하지 않습니다.

이 과제는 실제 compute(프로그램이 실행되는 EC2 인스턴스)를 포함합니다. 사용자 PC → 공인 IP를 가진 public proxy의8080 → 사설 IP만 가진 private app의8080 → private endpoint의443 → Secrets Manager 흐름입니다. private app은 일반 인터넷 경로나 NAT 없이 필요한 AWS API만 VPC endpoint로 접근합니다. VPC endpoint는 인터넷 출구 대신 VPC 내부 주소로 AWS 서비스에 연결하는 접점입니다. 두 EC2가 같은 단일 가용 영역이므로 고가용성 구성이라고 주장하지 않습니다.

[HTTP/네트워크 관찰](/learning/workshops/guided-activity-os-runtime-network)과 [비밀 값 취급](/learning/workshops/week-12)을 먼저 수행합니다. cloud 계정이 없어도 아래 문법·provider 검증까지 실행할 수 있습니다. **실제 sandbox 배포·secret 주입·drift·회수는 이 과제의 별도 필수 실행 단계**이며, 계정이 없어서 못 했으면 미실행으로 기록합니다. validate 통과만으로 전체 과제를 완료 처리하지 않습니다.

## 준비와 시작 위치

1. [OpenTofu 공식 설치](https://opentofu.org/docs/intro/install/)에서 OS/CPU에 맞는 배포를 설치하고 `tofu version`을 확인합니다. 이 starter는 OpenTofu1.8이상2미만, AWS provider5.x를 사용합니다. 제공된 lockfile은 검증한 provider 선택을 고정합니다.
2. 로컬 파일은 `learning-labs/guided/cloud-iac/`에 모두 있습니다. `main.tf`는 network/IAM/secret metadata/EC2, `variables.tf`는 입력 계약, 두 `*-user-data.sh.tftpl`은 EC2 첫 부팅 프로그램, `scripts/secret-file.py`는 터미널 echo 없이 값을 받아 권한600 파일에 저장합니다.
3. 실제 단계에는 운영과 분리된 AWS sandbox 계정, AWS CLIv2, 단기 SSO profile, 해당 계정의 실습 허가·예산이 필요합니다. 비용 항목은 EC2두 대/EBS두 개/interface endpoint세 개/public IPv4/Secrets Manager입니다. 무료라고 가정하지 말고 해당 region의 현재 비용을 계정 담당자와 확인합니다. 이 문서 수정 검증에서는 AWS 자원을 생성하지 않았습니다.

편집기에서 `life-os` 폴더를 열고 **새 터미널**을 시작합니다. `pwd`의 끝이 `life-os`인지 확인하세요. 이전 실습의 임시 폴더나 다른 lab에 있다면 그 터미널을 재사용하지 말고 새 터미널을 엽니다. 아래 `cd learning` 뒤의 실행 위치는 **학습 패키지 루트**(`life-os/learning`)입니다.

```sh
cd learning
cd learning-labs/guided/cloud-iac
tofu version
tofu init -backend=false
tofu fmt -check
tofu validate
```

`init`은 provider 다운로드/서명·lock 확인, `fmt -check`는 HCL 형식, `validate`는 문법·타입·resource 참조를 검사합니다. 이 셋은 AWS 자원을 만들지 않습니다. 인터넷 없이 provider가 없으면 init은 실패하므로 네트워크 문제와 HCL 문제를 구분합니다. 정상은 `The configuration is valid.`입니다.

## 순서 1: 실제 실행 전 입력·계정·경계 확인

SSO profile을 아직 만들지 않았다면 `aws configure sso --profile learning-sandbox`에서 조직이 준 start URL/region/account/role을 선택합니다. 값을 추측해 운영 계정으로 진행하지 않습니다. 브라우저 로그인 뒤 아래 identity의 Account가 지정한 sandbox와 일치해야 합니다.

```sh
export AWS_PROFILE=learning-sandbox
aws sso login --profile learning-sandbox
aws sts get-caller-identity
cp terraform.tfvars.example terraform.tfvars
```

`terraform.tfvars`의 prefix를 자신만의 짧은 값으로 바꾸고, region을 실습 허용 region으로 설정합니다. allowed_http_cidr는 **본인 PC가 현재 사용하는 공인 IPv4 한 개/32**입니다. 예제127.0.0.1/32는 채워야 할 자리이므로 그대로는 외부 health 요청이 통하지 않습니다. 조직 네트워크 설정 또는 승인된 IP 확인 방법으로 확인한 값만 넣습니다. `0.0.0.0/0`은 입력 검증이 거절합니다. `.gitignore`는 tfvars/state/plan/.terraform/secret-input/artifacts를 제외하고 provider lockfile만 보관합니다. ignore는 암호화가 아니므로 로컬 디스크·파일 접근도 보호해야 합니다.

`main.tf`에서 다음 표를 직접 대조한 뒤 계획을 생성합니다.

| 경계     | 실제 선언                                         | 검토 기준                                                                     |
| -------- | ------------------------------------------------- | ----------------------------------------------------------------------------- |
| public   | public subnet+IGW route, proxy EC2 공인IP         | 외부 ingress8080은 내 IPv4/32만. SSH22 열지 않음                              |
| private  | private subnet local route만, app EC2 공인IP없음  | app8080은 proxy SG에서만, 외부 직접 접속 안 됨                                |
| API 출구 | secretsmanager/ssm/ssmmessages interface endpoint | private443, endpoint ingress는 private subnet                                 |
| 역할     | app 전용 EC2 trust/instance profile               | secret GetSecretValue는 이 secret ARN 하나, proxy에는 role없음                |
| 관리     | AmazonSSMManagedInstanceCore                      | agent 관리용 정책의 광범위한 resource 항목은 별도 확인. 앱 secret 정책과 구분 |
| 비밀 값  | secret metadata만 IaC에 선언                      | secret version/plaintext는 tfvars/user_data/state에 넣지 않음                 |

```sh
tofu plan -out=lab.tfplan
tofu show lab.tfplan
```

provider가 실제 AWS 정보를 읽으므로 plan에는 계정 권한이 필요합니다. EC2두 개, subnet두 개, endpoint세 개와 위 경계가 보여야 합니다. 변경 대상이 다른 실습/운영 자원이거나 예상하지 못한 destroy가 있으면 실행하지 않고 입력·state·계정을 확인합니다. 사람의 비용/범위 검토가 끝난 **그 saved plan**만 다음 단계에 씁니다. apply를 막지 못하는 `confirm_apply` 같은 가짜 승인 변수는 없습니다.

## 순서 2: 실제 compute 생성과 secret 값 주입

```sh
tofu apply lab.tfplan
tofu output
curl --max-time 10 "$(tofu output -raw health_url)"
```

saved plan apply는 다시 묻지 않고 반영하므로 명령 전에 검토해야 합니다. EC2가 처음 부팅하는 동안 connection refused/503이 나올 수 있습니다. AWS EC2 화면에서 두 인스턴스 상태 검사 완료와 Systems Manager의 private app 등록을 확인합니다. health는 `service:"private-app", secret_loaded:false`여야 합니다. 이 health는 비밀 값을 응답하지 않는 실습용 HTTP입니다. 사용자 로그인이나 실제 민감 데이터를 이 HTTP로 보내지 않습니다.

값을 명령 문자열이나 shell history에 넣지 않도록 비표시 입력 파일을 사용합니다. 아래 `secret_dir`는 새 **디렉터리**이고 value 파일은 아직 없어야 합니다. `secret-file.py`가 기존 파일 덮어쓰기를 거절합니다.

```sh
secret_dir=$(mktemp -d)
python3 scripts/secret-file.py "$secret_dir/value"
aws secretsmanager put-secret-value \
  --secret-id "$(tofu output -raw secret_arn)" \
  --secret-string "file://$secret_dir/value" --query ARN --output text
rm "$secret_dir/value"
rmdir "$secret_dir"
unset secret_dir
```

스크립트 prompt에 이 lab만의 연습 값을 입력합니다. 실제 회사 secret을 쓰지 않습니다. `put-secret-value` 실패 시 파일을 그대로 방치하지 말고 같은 rm/rmdir로 정리한 뒤 권한/region을 확인합니다. secret metadata만 state에 저장하고 실제 값은 Secrets Manager에 둡니다. 앱 role이 그 ARN을 읽어 `/run/lab-secret/value`의600 파일로 저장하며 HTTP에는 값 대신 존재 여부만 응답합니다.

처음 부팅할 때 값이 없었으므로 SSM에서 서비스를 다시 시작해 읽게 합니다. region이 profile 기본값과 다르면 모든 aws 명령에 `--region`을 같은 값으로 지정합니다.

```sh
lab_instance=$(tofu output -raw app_instance_id)
aws ssm describe-instance-information --filters "Key=InstanceIds,Values=$lab_instance"
lab_command=$(aws ssm send-command --instance-ids "$lab_instance" \
  --document-name AWS-RunShellScript \
  --parameters '{"commands":["systemctl restart lab-api","systemctl is-active lab-api"]}' \
  --query Command.CommandId --output text)
aws ssm wait command-executed --command-id "$lab_command" --instance-id "$lab_instance"
aws ssm get-command-invocation --command-id "$lab_command" --instance-id "$lab_instance" \
  --query '{Status:Status,Output:StandardOutputContent}'
curl --max-time 10 "$(tofu output -raw health_url)"
unset lab_instance lab_command
```

instance-information에 아직 등록되지 않았으면 send-command를 진행하지 않고 endpoint DNS/443·role·부팅 로그를 확인합니다. 정상은 command Success/active, health의 `secret_loaded:true`입니다. 이 결과가 compute 실행과 private role의 secret 주입 증거입니다. root계정 access key를 인스턴스 파일에 쓰는 단계는 없습니다.

## 순서 3: drift를 만들고 계획대로 복구

AWS Secrets Manager 화면에서 **이 prefix/app secret만** 찾고 Lab 태그 cloud-iac를 manual-drift로 바꿉니다. 비밀 값을 화면에 표시하지 않습니다.

```sh
tofu plan -detailed-exitcode
```

종료 코드0은 차이없음,2는 차이있음,1은 오류입니다. tag가 코드의 cloud-iac로 돌아가는 차이가 보여야 합니다. 코드가 아니라 실제 상태를 바꿨으므로 state 파일을 손으로 편집해 숨기지 않습니다.

```sh
tofu plan -out=repair.tfplan
tofu show repair.tfplan
```

출력이 tag 복구만인지 사람이 확인한 뒤 적용합니다.

```sh
tofu apply repair.tfplan
tofu plan -detailed-exitcode
```

마지막은0/No changes입니다. 코드 실수가 원인이면 코드를 고친 **새 plan**으로 앞으로 수정합니다. 과거 state 파일 덮어쓰기는 실제 자원을 되돌리지 않으며 추적을 망가뜨릴 수 있습니다. 협업 때는 접근 통제·암호화·잠금·버전 관리되는 remote state backend가 필요하고, 이 1인 실습의 local state를 팀 공유 운영 구성으로 표현하지 않습니다.

## 순서 4: 회수와 종료 상태 확인

```sh
tofu plan -destroy -out=destroy.tfplan
tofu show destroy.tfplan
```

삭제 대상이 이 실습 자원만인지 사람이 확인한 뒤 적용합니다.

```sh
tofu apply destroy.tfplan
tofu state list
```

종료 후 state에 관리 자원이 남지 않아야 합니다. AWS 화면에서 두 EC2 terminated, VPC/endpoint/role 제거를 확인합니다. Secrets Manager는 코드의 `recovery_window_in_days=7` 때문에 **즉시 소멸하지 않고 삭제 예약** 상태입니다. 이를 “secret이 사라졌다”고 오해하지 않습니다. 예약 중 같은 이름 재생성이 실패하면 새 prefix를 사용하거나 문서에 따라 그 secret의 복구·재사용 계획을 정합니다. 무조건 force delete로 바꾸지 않습니다. 실패한 destroy는 실패 자원·dependency를 확인하고 같은 state로 다시 plan/destroy합니다. `.terraform`이나 state부터 삭제하면 회수 대상 추적이 사라집니다.

## 실패와 복구

문법 실습은 `variables.tf`에서 allowed_http_cidr의 error_message 끝에 세미콜론을 임시로 넣고 `tofu validate`로 HCL 오류를 확인하는 것입니다. 제거한 뒤 fmt/validate가 통과해야 합니다. HCL은 JavaScript의 세미콜론/객체 comma 문법과 다릅니다.

실제 health 실패는 계정/region → EC2 상태 검사 → 현재 공인IP/32 → proxy8080/app8080 SG → SSM 등록 → `systemctl status lab-api` 순서로 좁힙니다. SSM Run Command에서 `journalctl -u lab-api -n 30 --no-pager`를 실행해 부팅 오류를 보되 secret 파일을 cat하지 않습니다. AccessDenied이면 앱의 exact secret ARN 정책과 profile의 관리 권한을 분리해 확인합니다. endpoint 비용을 피하려고 인터넷 전체 ingress를 여는 수정은 해결책이 아닙니다.

## 공식 자료: 읽을 범위와 질문

[OpenTofu plan의 Saved Plans와 Detailed Exitcode](https://opentofu.org/docs/cli/commands/plan/)를 읽고 “saved plan apply 전에 사람이 무엇을 확인해야 하는가?”에 답합니다. [SSM VPC endpoint 설정](https://docs.aws.amazon.com/systems-manager/latest/userguide/setup-create-vpc.html)의 DNS/보안 그룹/endpoint 요구를 현재 세 endpoint와 대조합니다. [Secrets Manager 삭제 예약](https://docs.aws.amazon.com/secretsmanager/latest/userguide/manage_delete-secret.html)에서 recovery window 동안의 상태와 이름 재사용을 확인합니다. [AWS CLI profile 설정](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-files.html)에서 region/profile 적용 순서를 확인합니다.

## 완료 증거와 과제 연결

완성 예시: “local fmt/validate 통과. sandbox 계정·region·내IPv4/32 확인. saved plan의 public/private EC2·secret ARN 정책 검토. apply 후 private health false→SSM refresh 뒤 true. Lab 태그 drift 차이2→복구0. destroy 후 compute/network/role 제거, secret 삭제예약.” 외부 단계를 실행하지 않았다면 예시를 자신의 결과처럼 복사하지 않습니다.

```text
검증한 도구/provider 버전 / local fmt·init·validate:
sandbox 계정 식별(마스킹)·region·비용 범위 / plan 검토 항목:
public/private·route·SG·role·exact secret ARN 경계:
apply/compute 상태 / health false→true / secret 원문 없이 주입한 방법:
drift 변경 항목 / plan diff·exit2 / 복구 후exit0:
destroy 결과 / 남은 자원 / secret 삭제 예약 상태:
미실행 단계와 정확한 준비 조건 / 다음 확인 경로:
```

IAM/network/secret/compute는 순서1/2, state·plan/apply는 순서1/2, drift·전진 복구는 순서3, 회수는 순서4에 대응합니다. 실제 계정 단계가 남아 있으면 그 부분은 미완료입니다. 코드와 실행 절차가 있다는 사실을 배포 완료 증거로 대신하지 않습니다.
