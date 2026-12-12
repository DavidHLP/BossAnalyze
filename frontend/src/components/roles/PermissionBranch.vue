<script setup lang="ts">
import { RiArrowRightSLine } from '@remixicon/vue'
import type { PermissionNode } from '@/lib/roles'

const props = defineProps<{ node: PermissionNode; selected: number[]; grantNumbers: ReadonlyMap<string, number>; partial: ReadonlySet<number>; collapsed: number[]; disabled?: boolean }>()
const emit = defineEmits<{ toggle: [id: number, checked: boolean]; expand: [id: number, open: boolean] }>()

function toggle(value: boolean | 'indeterminate') {
  // A mixed parent is already granted. Toggling it clears the branch.
  emit('toggle', props.node.id, value === true && !props.partial.has(props.node.id))
}
</script>

<template>
  <UiCollapsible :open="!collapsed.includes(node.id)" as-child
    @update:open="(open) => emit('expand', node.id, open)">
    <li>
      <div class="flex min-h-10 items-center gap-2 rounded-md px-1 py-1 hover:bg-muted/50">
        <UiCollapsibleTrigger v-if="node.children.length" as-child>
          <UiButton
            variant="ghost"
            size="icon-sm"
            :aria-label="`展开或收起${node.title}`"
            class="group shrink-0"
          >
            <RiArrowRightSLine class="size-4 group-data-open:rotate-90"
              aria-hidden="true" />
          </UiButton>
        </UiCollapsibleTrigger>
        <span v-else class="w-8 shrink-0" aria-hidden="true" />
        <UiCheckbox
          :model-value="partial.has(node.id) ? 'indeterminate' : selected.includes(node.id)"
          :aria-describedby="`grant-state-${node.id}`"
          :disabled="disabled || !node.permission"
          :aria-label="`授权${node.title}`"
          class="shrink-0"
          @update:model-value="toggle"
        />
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="min-w-0 break-all text-sm font-medium">{{ node.title }}</span>
            <span :id="`grant-state-${node.id}`" class="contents text-xs">
              <span v-if="grantNumbers.has(node.permission)" class="text-primary tabular-nums">已授权 #{{ grantNumbers.get(node.permission) }}</span>
              <span v-else-if="!node.permission" class="text-muted-foreground">仅作路径</span>
              <span v-if="partial.has(node.id)" class="text-muted-foreground">子项未全选</span>
            </span>
            <StatusBadge v-if="node.type === 'F'">操作</StatusBadge>
            <StatusBadge v-if="node.status === 0" tone="neutral">停用</StatusBadge>
          </div>
          <p v-if="node.permission" class="mt-0.5 break-all font-mono text-xs text-muted-foreground">
            {{ node.permission }}
          </p>
        </div>
      </div>
      <UiCollapsibleContent v-if="node.children.length">
        <ul class="ml-1 space-y-1 border-l border-border pl-1 sm:ml-3 sm:pl-2">
          <PermissionBranch
            v-for="child in node.children"
            :key="child.id"
            :node="child"
            :selected="selected"
            :grant-numbers="grantNumbers"
            :partial="partial"
            :collapsed="collapsed"
            :disabled="disabled"
            @expand="(id, open) => emit('expand', id, open)"
            @toggle="(id, checked) => emit('toggle', id, checked)"
          />
        </ul>
      </UiCollapsibleContent>
    </li>
  </UiCollapsible>
</template>
