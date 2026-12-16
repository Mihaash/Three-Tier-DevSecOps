#!/bin/bash
set -Eeuo pipefail

export DEBIAN_FRONTEND=noninteractive
trap 'echo "Tool installation failed at line $LINENO" >&2' ERR

work_dir=$(mktemp -d)
trap 'rm -rf -- "$work_dir"' EXIT

echo "Installing Java and bootstrap dependencies"
apt-get update
apt-get install -y ca-certificates curl fontconfig gnupg openjdk-21-jdk-headless unzip
java --version

echo "Installing Jenkins LTS and Docker"
install -d -m 0755 /etc/apt/keyrings
curl -fsSL https://pkg.jenkins.io/debian-stable/jenkins.io-2026.key \
  -o /etc/apt/keyrings/jenkins.asc
echo 'deb [signed-by=/etc/apt/keyrings/jenkins.asc] https://pkg.jenkins.io/debian-stable binary/' \
  > /etc/apt/sources.list.d/jenkins.list

apt-get update
apt-get install -y docker.io jenkins
usermod -aG docker jenkins
usermod -aG docker ubuntu
systemctl enable --now docker jenkins
systemctl restart jenkins

echo "Starting SonarQube"
echo 'vm.max_map_count=524288' > /etc/sysctl.d/99-sonarqube.conf
sysctl -p /etc/sysctl.d/99-sonarqube.conf
if docker container inspect sonar >/dev/null 2>&1; then
  docker start sonar
else
  docker run -d --name sonar --restart unless-stopped -p 9000:9000 \
    --ulimit nofile=131072:131072 --ulimit nproc=8192:8192 \
    sonarqube:community
fi

echo "Installing AWS CLI, kubectl, and eksctl"
curl -fsSL https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip \
  -o "$work_dir/awscliv2.zip"
unzip -q "$work_dir/awscliv2.zip" -d "$work_dir"
"$work_dir/aws/install" --update
aws --version

curl -fsSL https://dl.k8s.io/release/v1.28.4/bin/linux/amd64/kubectl \
  -o "$work_dir/kubectl"
install -m 0755 "$work_dir/kubectl" /usr/local/bin/kubectl
kubectl version --client

curl -fsSL https://github.com/eksctl-io/eksctl/releases/latest/download/eksctl_Linux_amd64.tar.gz \
  | tar -xz -C "$work_dir"
install -m 0755 "$work_dir/eksctl" /usr/local/bin/eksctl
eksctl version

echo "Installing Terraform and Trivy"
curl -fsSL https://apt.releases.hashicorp.com/gpg \
  | gpg --batch --yes --dearmor -o /etc/apt/keyrings/hashicorp.gpg
echo 'deb [signed-by=/etc/apt/keyrings/hashicorp.gpg] https://apt.releases.hashicorp.com jammy main' \
  > /etc/apt/sources.list.d/hashicorp.list

curl -fsSL https://aquasecurity.github.io/trivy-repo/deb/public.key \
  | gpg --batch --yes --dearmor -o /etc/apt/keyrings/trivy.gpg
echo 'deb [signed-by=/etc/apt/keyrings/trivy.gpg] https://aquasecurity.github.io/trivy-repo/deb generic main' \
  > /etc/apt/sources.list.d/trivy.list

apt-get update
apt-get install -y terraform trivy

echo "Installing Helm"
snap install helm --classic

echo "Tool installation complete"
