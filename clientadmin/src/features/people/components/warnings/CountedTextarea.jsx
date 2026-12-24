// A text box with its character count. One element, because <Field> takes exactly one control.
export default function CountedTextarea({ value, maxLength, ...rest }) {
  return (
    <>
      <textarea value={value} maxLength={maxLength} {...rest} />
      <div className="warn-counter">
        {value.length.toLocaleString()} / {maxLength.toLocaleString()}
      </div>
    </>
  )
}
