<script setup lang="ts">
defineProps<{ open: boolean }>()
const emit = defineEmits<{
  cancel: []
  discard: []
  closeAutoFocus: []
}>()
</script>

<template>
  <UiDialog :open="open" @update:open="!$event && emit('cancel')">
    <UiDialogContent :show-close-button="false" @interact-outside.prevent @close-auto-focus.prevent="emit('closeAutoFocus')">
      <UiDialogHeader>
        <UiDialogTitle>放弃未保存的修改？</UiDialogTitle>
        <UiDialogDescription>本次编辑将丢失。</UiDialogDescription>
      </UiDialogHeader>
      <UiDialogFooter>
        <UiButton type="button" variant="outline" @click="emit('cancel')">继续编辑</UiButton>
        <UiButton type="button" variant="destructive" @click="emit('discard')">放弃修改</UiButton>
      </UiDialogFooter>
    </UiDialogContent>
  </UiDialog>
</template>
