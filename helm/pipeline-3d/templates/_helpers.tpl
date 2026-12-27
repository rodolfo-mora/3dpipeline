{{- define "pipeline-3d.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "pipeline-3d.fullname" -}}
{{- if .Values.fullnameOverride -}}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- $name := default .Chart.Name .Values.nameOverride -}}
{{- if contains $name .Release.Name -}}
{{- .Release.Name | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}
{{- end -}}

{{- define "pipeline-3d.labels" -}}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" }}
app.kubernetes.io/name: {{ include "pipeline-3d.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end -}}

{{- define "pipeline-3d.selectorLabels" -}}
app.kubernetes.io/name: {{ include "pipeline-3d.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{- define "pipeline-3d.mysqlName" -}}
{{- printf "%s-mysql" (include "pipeline-3d.fullname" .) | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "pipeline-3d.mysqlHost" -}}
{{- if .Values.database.mysql.deploy -}}
{{- include "pipeline-3d.mysqlName" . -}}
{{- else -}}
{{- required "database.mysql.host is required when database.client is mysql and database.mysql.deploy is false" .Values.database.mysql.host -}}
{{- end -}}
{{- end -}}

{{- define "pipeline-3d.secretName" -}}
{{- include "pipeline-3d.fullname" . -}}
{{- end -}}

{{- define "pipeline-3d.mysqlSecretName" -}}
{{- if .Values.database.mysql.existingSecret -}}
{{- .Values.database.mysql.existingSecret -}}
{{- else -}}
{{- include "pipeline-3d.fullname" . -}}
{{- end -}}
{{- end -}}
