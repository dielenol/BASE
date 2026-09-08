provider "aws" {
  region = var.region
}
locals {
  tags = { ManagedBy = "OpenTofu", Lab = "cloud-iac", Name = var.prefix }
}
data "aws_availability_zones" "available" {
  state = "available"
}
data "aws_ssm_parameter" "al2023" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64"
}
resource "aws_vpc" "lab" {
  cidr_block           = "10.42.0.0/16"
  enable_dns_support   = true
  enable_dns_hostnames = true
  tags                 = local.tags
}
resource "aws_subnet" "public" {
  vpc_id                  = aws_vpc.lab.id
  cidr_block              = "10.42.1.0/24"
  availability_zone       = data.aws_availability_zones.available.names[0]
  map_public_ip_on_launch = true
  tags                    = merge(local.tags, { Name = "${var.prefix}-public" })
}
resource "aws_subnet" "private" {
  vpc_id                  = aws_vpc.lab.id
  cidr_block              = "10.42.2.0/24"
  availability_zone       = data.aws_availability_zones.available.names[0]
  map_public_ip_on_launch = false
  tags                    = merge(local.tags, { Name = "${var.prefix}-private" })
}
resource "aws_internet_gateway" "lab" {
  vpc_id = aws_vpc.lab.id
  tags   = local.tags
}
resource "aws_route_table" "public" {
  vpc_id = aws_vpc.lab.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.lab.id
  }
  tags = local.tags
}
resource "aws_route_table_association" "public" {
  subnet_id      = aws_subnet.public.id
  route_table_id = aws_route_table.public.id
}
resource "aws_route_table" "private" {
  vpc_id = aws_vpc.lab.id
  tags   = local.tags
}
resource "aws_route_table_association" "private" {
  subnet_id      = aws_subnet.private.id
  route_table_id = aws_route_table.private.id
}
resource "aws_security_group" "proxy" {
  name_prefix = "${var.prefix}-proxy-"
  vpc_id      = aws_vpc.lab.id
  ingress {
    from_port   = 8080
    to_port     = 8080
    protocol    = "tcp"
    cidr_blocks = [var.allowed_http_cidr]
  }
  egress {
    from_port   = 8080
    to_port     = 8080
    protocol    = "tcp"
    cidr_blocks = [aws_subnet.private.cidr_block]
  }
  tags = local.tags
}
resource "aws_security_group" "app" {
  name_prefix = "${var.prefix}-app-"
  vpc_id      = aws_vpc.lab.id
  ingress {
    from_port       = 8080
    to_port         = 8080
    protocol        = "tcp"
    security_groups = [aws_security_group.proxy.id]
  }
  egress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = [aws_vpc.lab.cidr_block]
  }
  tags = local.tags
}
resource "aws_security_group" "endpoints" {
  name_prefix = "${var.prefix}-endpoints-"
  vpc_id      = aws_vpc.lab.id
  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = [aws_subnet.private.cidr_block]
  }
  tags = local.tags
}
resource "aws_vpc_endpoint" "services" {
  for_each            = toset(["secretsmanager", "ssm", "ssmmessages"])
  vpc_id              = aws_vpc.lab.id
  service_name        = "com.amazonaws.${var.region}.${each.value}"
  vpc_endpoint_type   = "Interface"
  subnet_ids          = [aws_subnet.private.id]
  security_group_ids  = [aws_security_group.endpoints.id]
  private_dns_enabled = true
  tags                = local.tags
}
resource "aws_secretsmanager_secret" "app" {
  name                    = "${var.prefix}/app"
  recovery_window_in_days = 7
  tags                    = local.tags
}
resource "aws_iam_role" "app" {
  name = "${var.prefix}-app"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "ec2.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
  tags = local.tags
}
resource "aws_iam_role_policy" "secret_read" {
  name = "read-one-secret"
  role = aws_iam_role.app.id
  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = ["secretsmanager:GetSecretValue"], Resource = aws_secretsmanager_secret.app.arn }]
  })
}
resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.app.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}
resource "aws_iam_instance_profile" "app" {
  name = "${var.prefix}-app"
  role = aws_iam_role.app.name
}
resource "aws_instance" "app" {
  ami                         = data.aws_ssm_parameter.al2023.value
  instance_type               = "t3.micro"
  subnet_id                   = aws_subnet.private.id
  associate_public_ip_address = false
  vpc_security_group_ids      = [aws_security_group.app.id]
  iam_instance_profile        = aws_iam_instance_profile.app.name
  user_data = templatefile("${path.module}/app-user-data.sh.tftpl", {
    secret_arn = aws_secretsmanager_secret.app.arn
    region     = var.region
  })
  user_data_replace_on_change = true
  metadata_options {
    http_tokens = "required"
  }
  root_block_device {
    encrypted   = true
    volume_size = 8
  }
  depends_on = [aws_vpc_endpoint.services, aws_iam_role_policy.secret_read, aws_iam_role_policy_attachment.ssm]
  tags       = merge(local.tags, { Name = "${var.prefix}-private-app" })
}
resource "aws_instance" "proxy" {
  ami                         = data.aws_ssm_parameter.al2023.value
  instance_type               = "t3.micro"
  subnet_id                   = aws_subnet.public.id
  associate_public_ip_address = true
  vpc_security_group_ids      = [aws_security_group.proxy.id]
  user_data                   = templatefile("${path.module}/proxy-user-data.sh.tftpl", { app_ip = aws_instance.app.private_ip })
  user_data_replace_on_change = true
  metadata_options {
    http_tokens = "required"
  }
  root_block_device {
    encrypted   = true
    volume_size = 8
  }
  tags = merge(local.tags, { Name = "${var.prefix}-public-proxy" })
}
output "health_url" {
  value = "http://${aws_instance.proxy.public_ip}:8080/health"
}
output "app_instance_id" {
  value = aws_instance.app.id
}
output "secret_arn" {
  value = aws_secretsmanager_secret.app.arn
}
output "network_boundary" {
  value = { public_subnet = aws_subnet.public.id, private_subnet = aws_subnet.private.id, private_ip = aws_instance.app.private_ip }
}
