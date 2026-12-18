<template>
  <view
    class="pull-slot"
    :class="{ 'pull-slot--settling': !height, 'pull-slot--refreshing': refreshing }"
    :style="{ '--pull-height': height + 'px' }"
  >
    <view v-if="height || refreshing" class="pull-hint">
      <view class="pull-spinner" aria-hidden="true" />
      <text>{{ label }}</text>
    </view>
  </view>
</template>

<script setup lang="ts">
defineProps<{ height: number; refreshing: boolean; label: string }>()
</script>

<style scoped lang="scss">
.pull-slot {
  --hint-line: 45rpx;
  height: var(--pull-height);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}
.pull-slot--refreshing {
  /* Include any space already reserved below the navigation or search box. */
  height: calc(32px + var(--hint-line) + 32px - var(--pull-top-inset, 0px));
}
.pull-slot--settling { transition: height 180ms ease-out; }
.pull-hint {
  margin-bottom: var(--pull-top-inset, 0px);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 15rpx;
  font-size: $hh-font-body-lg;
  line-height: var(--hint-line);
  color: #4b4b4b;
}
.pull-spinner {
  width: 38rpx;
  height: 38rpx;
  box-sizing: border-box;
  border: 3rpx solid rgba(61, 173, 125, 0.22);
  border-top-color: #3dad7d;
  border-radius: 50%;
  animation: pullSpin 0.8s linear infinite;
}
@keyframes pullSpin { to { transform: rotate(360deg); } }
</style>
