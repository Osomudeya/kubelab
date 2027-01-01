/**
 * Tooltip — popover for contextual help, on hover, keyboard focus or tap.
 * On phones it sits at the bottom of the screen, so it can't push the page wider.
 * Usage: <Tooltip content="explanation"><HelpCircle /></Tooltip>
 */

const Tooltip = ({ content, children, side = 'top', width = 'w-52' }) => (
  <span className="relative group inline-flex items-center" tabIndex={0} aria-label={content}>
    {children}
    <span aria-hidden="true" className={`
      absolute z-30 ${width} max-w-[70vw] font-normal bg-gray-900 text-white text-xs rounded-lg px-3 py-2 leading-relaxed
      pointer-events-none select-none
      hidden group-hover:block group-focus:block
      max-sm:!fixed max-sm:!inset-x-4 max-sm:!bottom-4 max-sm:!top-auto max-sm:!w-auto max-sm:!max-w-none max-sm:!m-0 max-sm:!translate-x-0 max-sm:!translate-y-0
      ${side === 'top'    ? 'bottom-full left-1/2 -translate-x-1/2 mb-2' : ''}
      ${side === 'bottom' ? 'top-full left-1/2 -translate-x-1/2 mt-2'   : ''}
      ${side === 'right'  ? 'left-full top-1/2 -translate-y-1/2 ml-2'   : ''}
      ${side === 'left'   ? 'right-full top-1/2 -translate-y-1/2 mr-2'  : ''}
    `}>
      {content}
    </span>
  </span>
);

export default Tooltip;

