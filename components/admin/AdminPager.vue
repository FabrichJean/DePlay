<script setup lang="ts">
const props = defineProps<{ page: number, pageSize: number, total: number }>()
const emit = defineEmits<{ (event: 'update:page', page: number): void }>()
const pages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)))
const from = computed(() => (props.total ? (props.page - 1) * props.pageSize + 1 : 0))
const to = computed(() => Math.min(props.total, props.page * props.pageSize))
</script>

<template>
  <div class="adm-pager">
    <span>{{ from }}–{{ to }} of {{ total }}</span>
    <span class="adm-actions">
      <button type="button" class="btn btn-small" :disabled="page <= 1" @click="emit('update:page', page - 1)">Previous</button>
      <span>Page {{ page }} / {{ pages }}</span>
      <button type="button" class="btn btn-small" :disabled="page >= pages" @click="emit('update:page', page + 1)">Next</button>
    </span>
  </div>
</template>
