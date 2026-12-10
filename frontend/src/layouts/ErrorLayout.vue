<script setup lang="ts">
import type { Component } from 'vue'
import AppBrand from '@/components/AppBrand.vue'
import ThemeToggle from '@/components/ThemeToggle.vue'

defineProps<{ code: string; title: string; icon: Component }>()
</script>

<template>
  <div class="flex min-h-svh flex-col bg-background px-6 sm:px-10">
    <header class="flex h-16 items-center justify-between">
      <AppBrand />
      <ThemeToggle />
    </header>
    <main class="grid flex-1 place-items-center pb-16">
      <section class="flex w-full max-w-lg flex-col gap-5 rounded-lg border bg-card p-6 text-card-foreground sm:p-8">
        <p class="flex items-center gap-3 font-mono text-5xl font-semibold text-muted-foreground">
          <component :is="icon" class="size-9" aria-hidden="true" />{{ code }}
        </p>
        <h1 class="text-2xl font-semibold tracking-tight">{{ title }}</h1>
        <slot />
        <div class="flex flex-wrap gap-2">
          <slot name="actions" />
        </div>
      </section>
    </main>
  </div>
</template>
