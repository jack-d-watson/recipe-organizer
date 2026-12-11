import React from 'react';

function handleRecipeFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const recipe = e.target.files?.[0];
    const reader = new FileReader();
    if (!recipe) return;

    reader.onload = () => {
      try{
        const parsedData = JSON.parse(reader.result as string);
      }catch{
        //throw errors here, I guess
      }

    }  


}