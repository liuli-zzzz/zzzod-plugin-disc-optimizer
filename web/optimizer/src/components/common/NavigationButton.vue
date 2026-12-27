<template>
  <li>
    <button type="button" :aria-current="isActive ? 'page' : undefined"
      @click="handleClick"
      :class="{ 'active bg-neutral text-neutral-content': isActive }"
      class="text-base font-bold"
    >
      <i aria-hidden="true" :class="icon"></i>
      {{ label }}
    </button>
  </li>
</template>

<script setup lang="ts">
const props = defineProps<{
  label: string;
  icon: string;
  isActive: boolean;
}>();

const emit = defineEmits<{
  click: [];
}>();

function handleClick() {
  emit('click');
}
</script>