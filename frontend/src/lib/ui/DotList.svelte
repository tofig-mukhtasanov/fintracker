<script lang="ts">
  let {
    parts,
    class: className
  }: { parts: (string | null | undefined | false)[]; class?: string } = $props();

  const boxes = $derived.by(() => {
    const shown = parts.filter((part): part is string => Boolean(part));
    const last = shown.at(-1);
    if (shown.length < 2 || !last || /\s/.test(last)) return shown;
    return [...shown.slice(0, -2), `${shown.at(-2)}\u00a0·\u00a0${last}`];
  });
</script>

<!-- Each part is one box with its separator, so a line breaks only between parts. -->
<span class={className}>
  {#each boxes as part, i (i)}
    {@const last = i === boxes.length - 1}
    <span class="inline-block">{part}{last ? "" : "\u00a0·"}</span>{last ? "" : " "}
  {/each}
</span>
