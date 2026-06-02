#include <iostream>

using namespace std;

int main()
{
    int a,b,c,d,e,f;
    cout << "Enter 6 integars: ";
    cin >>a>>b>>c>>d>>e>>f;

    int num[6]={a,b,c,d,e,f};

    for(int i{}; i < 6; i++ ){
         if(num[i] % 3 == 0){
             cout << "Pop";
         }
         else if(num[i] % 3 != 0 && num[i] % 2 != 0){
             cout << " Snap";
         }
         else if(num[i] % 3 != 0 && num[i] % 2 == 0){
             cout << " Crackle ";
         }
         else{
             cout << " Null ";
         }
    }


    return 0;
}
