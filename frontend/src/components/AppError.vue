<script setup lang="ts">
import { RiErrorWarningLine } from '@remixicon/vue'
import ErrorLayout from '@/layouts/ErrorLayout.vue'

function reload() { window.location.reload() }
</script>

<template>
  <ErrorLayout code="500" title="暂时无法加载页面" :icon="RiErrorWarningLine">
    <p class="text-sm text-muted-foreground">请刷新页面，或返回工作台继续操作。</p>
    <template #actions>
      <UiButton type="button" @click="reload">重新加载</UiButton>
      <UiButton variant="outline" as-child><a href="/console">返回工作台</a></UiButton>
      <UiButton variant="outline" as-child><a href="/login">前往登录</a></UiButton>
    </template>
  </ErrorLayout>
</template>
