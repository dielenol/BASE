variable "region" {
  type    = string
  default = "ap-northeast-2"
}
variable "prefix" {
  type = string
  validation {
    condition     = can(regex("^[a-z0-9-]{3,20}$", var.prefix))
    error_message = "prefix는 3~20자의 소문자·숫자·하이픈입니다."
  }
}
variable "allowed_http_cidr" {
  type = string
  validation {
    condition     = can(cidrhost(var.allowed_http_cidr, 0)) && can(regex("^[0-9.]+/32$", var.allowed_http_cidr))
    error_message = "직접 확인한 학습자 공인 IPv4 한 개의 /32 CIDR을 입력하세요."
  }
}
